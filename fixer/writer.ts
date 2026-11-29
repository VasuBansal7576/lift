import { LanguageGenerator } from "./languages/generate.ts";
import {
  analyseLanguages,
  identifyLanguages,
  identifyLanguage,
  elementLanguage,
  baseLanguage,
  repairLanguageMatches,
} from "./languages/id.ts";
import { readLibrary, instantiateFingerprints } from "./fingerprints.ts";
import { timed } from "./profile.ts";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import {
  parsePatchSpec,
  type PatchOp,
  type PatchSpec,
} from "../shared/patch-spec.ts";
import { OllamaVisionProvider, gateModelAlt } from "./vision.ts";
import { imageContext } from "./alt-compose.ts";
import { captureImage } from "./image-capture.ts";
import { readImageText } from "./ocr.ts";
import { loadSecrets } from "./config.ts";
import { validateModelValue } from "./llm-schema.ts";
import type { ElementEvidence, FixerConfig, ScanSnapshot } from "./types.ts";
export const digest = (input: unknown) =>
  createHash("sha256").update(JSON.stringify(input)).digest("hex");
export {
  improveContrast,
  destinationName,
  contextualName,
  descriptiveWords,
  imageName,
  detectedLanguage,
  fallbackOps,
  limitRepairOps,
} from "./rules.ts";
import {
  fallbackOps,
  imageName,
  destinationName,
  limitRepairOps,
  knownEnglishCaption,
} from "./rules.ts";
export async function writeSpec(
  page: Page,
  scan: ScanSnapshot,
  c: FixerConfig,
  cacheDir: string,
  sampleDir?: string,
) {
  loadSecrets();
  const key = process.env.GEMINI_API_KEY;
  scan.language ??= await analyseLanguages(scan);
  const reused = c.fingerprints?.enabled
    ? instantiateFingerprints(
        scan,
        c,
        readLibrary(c.fingerprints.path),
        new URL(page.url()).origin,
      )
    : undefined;
  const fallback = fallbackOps(scan, c, reused?.satisfied, {
    deferLanguageGate: true,
  });
  // Preserve the exact provenance before any provider replaces an operation.
  const englishRuleKeys = new Set(
    (reused
      ? fallbackOps(scan, c, undefined, { deferLanguageGate: true })
      : fallback
    ).ops.map((op) => JSON.stringify(op)),
  );
  const ops = [...(reused?.ops || []), ...fallback.ops],
    evidence = [...(reused?.evidence || []), ...fallback.evidence],
    pending = fallback.pending;
  const fingerprints = reused?.metrics;
  const reusedAttribute = (e: ElementEvidence, name: string) =>
    fingerprints?.matchedOps.some(
      (op) =>
        op.op === "setAttribute" &&
        op.selector === e.selector &&
        op.name === name,
    );
  if (fingerprints?.hits)
    pending.push(
      `${fingerprints.hits} structural template operations rebound to current page evidence; this site's full gate still required.`,
    );
  if (scan.findings.some((f) => /duplicate-id/.test(f.rule)))
    pending.push(
      "Duplicate ids need source repair: external CSS, scripts and IDREF consumers cannot be proven safe by a read-only DOM scan.",
    );
  let calls = 0,
    used = 0,
    quotaExhausted = false;
  let unavailableStatus: number | undefined;
  mkdirSync(cacheDir, { recursive: true });
  const call = async (
    kind: "context" | "imageBatch",
    parts: unknown[],
    prompt: string,
  ) => {
    const cache = join(
      cacheDir,
      digest({ model: c.gemini.model, prompt, parts }) + ".json",
    );
    if (existsSync(cache)) {
      const value = JSON.parse(readFileSync(cache, "utf8"));
      validateModelValue(value, kind);
      return value;
    }
    if (
      !key ||
      !c.gemini.enabled ||
      calls >= c.gemini.maxCalls ||
      quotaExhausted
    )
      throw new Error("Model unavailable or per-page call budget reached");
    calls++;
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${c.gemini.model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(c.gemini.timeoutMs),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, ...parts] }],
          generationConfig: {
            temperature: 0,
            ...(c.gemini.model.startsWith("gemma-")
              ? {}
              : { responseMimeType: "application/json" }),
            maxOutputTokens: c.gemini.maxOutputTokens,
          },
        }),
      },
    );
    if ([429, 503].includes(response.status)) {
      quotaExhausted = true;
      unavailableStatus = response.status;
    }
    if (!response.ok)
      throw new Error(
        `Model HTTP ${response.status}; labelled deterministic fallback retained`,
      );
    let value: any;
    try {
      const data = (await response.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text =
        data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("") || "null";
      value = JSON.parse(
        text.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, "$1"),
      );
      validateModelValue(value, kind);
    } catch {
      quotaExhausted = true;
      unavailableStatus = 200;
      throw new Error(
        "Model response failed JSON/schema validation; labelled rules retained",
      );
    }
    writeFileSync(cache, JSON.stringify(value));
    return value;
  };
  const set = (
    e: ElementEvidence | string,
    name: string,
    value: string,
    source: string,
    review: boolean,
  ) => {
    const selector = typeof e === "string" ? e : e.selector;
    for (let i = ops.length - 1; i >= 0; i--) {
      const o = ops[i];
      if (o.op === "setAttribute" && o.selector === selector && o.name === name)
        ops.splice(i, 1);
    }
    for (let i = evidence.length - 1; i >= 0; i--)
      if (evidence[i].selector === selector && evidence[i].attribute === name)
        evidence.splice(i, 1);
    ops.push({ op: "setAttribute", selector, name, value });
    evidence.push({ selector, attribute: name, value, source, review });
    used++;
  };
  // OCR sees the rendered pixels and can name image-only links even when the model is unavailable.
  for (const e of scan.elements
    .filter(
      (e) =>
        c.rules.alt && e.image && e.alt === null && e.imageLoaded && e.href,
    )
    .slice(0, c.ocr.maxImages)) {
    const text = await readImageText(page, e, c);
    if (text)
      set(
        e,
        "alt",
        text,
        "OCR: visible text from actual functional image",
        true,
      );
    if (c.ocr.enabled) await page.waitForTimeout(c.ocr.intervalMs);
  }
  const samples: NonNullable<import("./types.ts").SiteResult["visionSamples"]> =
    [];
  const local = new OllamaVisionProvider(c, join(cacheDir, "local"));
  const localImageLimit = Math.min(c.vision.maxImages, 6);
  const translation = new LanguageGenerator(
    "qwen2.5:3b",
    join(cacheDir, "local-translation"),
    Math.max(0, 20 - c.gemini.maxCalls - localImageLimit),
    { provider: "ollama" },
  );
  const captures = new Map<string, Promise<Buffer>>();
  const imageBytes = (e: ElementEvidence) => {
    if (!captures.has(e.selector))
      captures.set(e.selector, captureImage(page, e, c));
    return captures.get(e.selector)!;
  };
  const rankProvider = (name: string) =>
    c.vision.order.indexOf(name as (typeof c.vision.order)[number]);
  const existing = (e: ElementEvidence) =>
    evidence.find((p) => p.selector === e.selector && p.attribute === "alt");
  const sourceProvider = (source: string) =>
    source.startsWith("model (local)")
      ? "local"
      : source.startsWith(c.gemini.model + ":")
        ? "gemini"
        : "rules";
  const chosenProvider = new Map<string, string>();
  const shouldTry = (e: ElementEvidence, provider: string) =>
    !reusedAttribute(e, "alt") &&
    (!existing(e) ||
      rankProvider(provider) <
        rankProvider(
          chosenProvider.get(e.selector) || sourceProvider(existing(e)!.source),
        ));
  const localRun = async () => {
    if (!c.rules.alt || !c.vision.local.enabled) return;
    for (const e of scan.elements
      .filter(
        (e) =>
          e.image &&
          e.imageLoaded &&
          e.alt === null &&
          !imageName(e, c)?.source.startsWith("decorative:") &&
          shouldTry(e, "local"),
      )
      .slice(0, localImageLimit)) {
      try {
        const image = await imageBytes(e);
        const ocr =
          evidence.find(
            (p) =>
              p.selector === e.selector &&
              p.attribute === "alt" &&
              p.source.startsWith("OCR:"),
          )?.value ||
          (await readImageText(page, e, c, true)) ||
          "";
        const description = await timed("vision", () =>
          local.describe(image, {
            ocr,
            ...imageContext(e, e.href ? destinationName(e.href) : null),
            language: elementLanguage(e, scan) || undefined,
          }),
        );
        const targetLanguage = elementLanguage(e, scan);
        if (
          description.text &&
          targetLanguage &&
          baseLanguage(targetLanguage) !== "en"
        ) {
          const [sourceLanguage] = await identifyLanguages(
            [description.text],
            12,
          );
          if (
            sourceLanguage.language &&
            baseLanguage(sourceLanguage.language) !==
              baseLanguage(targetLanguage)
          ) {
            const translated = await translation.rewrite(
              description.text,
              sourceLanguage.language,
              targetLanguage,
            );
            if (translated.text) {
              const quality = gateModelAlt(translated.text, c, ocr, {
                ...imageContext(e, e.href ? destinationName(e.href) : null),
                language: targetLanguage,
              });
              description.text = quality.text || "";
              description.rejection = quality.reason;
              description.source += ` + ${translated.model} meaning-gated translation`;
              description.altSource = description.source;
            } else {
              description.proposal = description.text;
              description.text = "";
              description.rejection =
                "Native caption translation withheld: " +
                (translated.unevaluated ||
                  translated.gate?.hardFails.join(", "));
            }
          }
        }
        const file =
          "alt-sample-" + description.imageHash.slice(0, 20) + ".png";
        if (sampleDir) writeFileSync(join(sampleDir, file), image);
        samples.push({
          selector: e.selector,
          image: file,
          alt: description.text || description.proposal || "",
          source: description.source,
          accepted: !!description.text || !!description.decorative,
          reason: description.rejection,
        });
        if (description.text || description.decorative) {
          chosenProvider.set(e.selector, "local");
          set(
            e,
            "alt",
            description.text,
            description.altSource || description.source,
            true,
          );
        } else
          pending.push(
            `${e.selector}: local model caption rejected (${description.rejection}); next provider or needs description`,
          );
      } catch (error) {
        pending.push(
          `${e.selector}: local vision failed (${error instanceof Error ? error.message : "unknown"}); next provider or needs description`,
        );
      }
    }
  };
  if (rankProvider("local") < rankProvider("gemini")) await localRun();
  if (c.gemini.enabled && key) {
    const candidates = scan.elements
      .filter((e) => !e.named && (e.input || ["button", "a"].includes(e.tag)))
      .filter(
        (e) =>
          !scan.elements.some(
            (img) =>
              img.image &&
              img.anchorSelector === e.selector &&
              evidence.some(
                (p) =>
                  p.attribute === "alt" &&
                  p.selector === img.selector &&
                  p.value.trim(),
              ),
          ),
      )
      .slice(0, 20);
    if (
      (!scan.lang &&
        !ops.some((o) => o.op === "setAttribute" && o.name === "lang")) ||
      candidates.some(
        (e) =>
          !ops.some(
            (o) =>
              o.op === "setAttribute" &&
              o.selector === e.selector &&
              o.name === "aria-label",
          ),
      )
    )
      try {
        const raw = await timed("llm", () =>
          call(
            "context",
            [
              {
                text: JSON.stringify({
                  sample: scan.elements
                    .map((e) => e.text)
                    .filter(Boolean)
                    .join(" ")
                    .slice(0, 5000),
                  controls: candidates.map((e, i) => ({
                    selector: String(i),
                    context: e.context,
                    placeholder: e.placeholder,
                    title: e.title,
                    targetLanguage: elementLanguage(e, scan),
                    iconSemantic:
                      e.icon?.match(
                        /(?:^|[-_# ])(search|menu|cart|close|next|previous|download|user|home|play|pause|expand|collapse)(?:$|[-_ ])/i,
                      )?.[1] || null,
                  })),
                }),
              },
            ],
            c.gemini.contextPrompt +
              " Each control includes its own targetLanguage. Copy author text in that language; for an explicit iconSemantic, a short translation of that action is also permitted. Unknown/unsupported language: omit the label. Never default to English.",
          ),
        );
        if (c.rules.labels)
          for (const label of raw.labels) {
            const e = candidates[Number(label.selector)];
            if (
              e &&
              ([e.title, e.placeholder, e.context]
                .join(" ")
                .toLowerCase()
                .includes(label.text.toLowerCase()) ||
                (label.text.length <= 80 &&
                  /(?:^|[-_# ])(search|menu|cart|close|next|previous|download|user|home|play|pause|expand|collapse)(?:$|[-_ ])/i.test(
                    e.icon || "",
                  )))
            )
              set(
                e,
                "aria-label",
                label.text,
                `${c.gemini.model}: author context or translated explicit icon action`,
                true,
              );
          }
      } catch (error) {
        pending.push(
          `Model context: ${error instanceof Error ? error.message : "failed"}`,
        );
      }
    const images = scan.elements
      .filter(
        (e) =>
          e.image &&
          e.imageLoaded &&
          e.alt === null &&
          shouldTry(e, "gemini") &&
          !imageName(e, c)?.source.startsWith("decorative:"),
      )
      .sort((a, b) => b.width * b.height - a.width * a.height);
    if (c.rules.alt && !quotaExhausted)
      for (
        let offset = 0;
        offset < images.length;
        offset += c.gemini.imagesPerBatch
      ) {
        const batch = images.slice(offset, offset + c.gemini.imagesPerBatch),
          parts: unknown[] = [];
        const sent = new Map<string, ElementEvidence>();
        for (const [i, e] of batch.entries())
          try {
            const bytes = await imageBytes(e);
            const id = String(i);
            sent.set(id, e);
            parts.push(
              {
                text: JSON.stringify({
                  id,
                  context: e.figcaption || e.context,
                  link: e.href,
                  src: e.src,
                  lang: elementLanguage(e, scan),
                  width: e.naturalWidth,
                  height: e.naturalHeight,
                }),
              },
              {
                inlineData: {
                  mimeType: "image/png",
                  data: bytes.toString("base64"),
                },
              },
            );
          } catch {
            pending.push(`${e.selector}: rendered image unavailable for model`);
          }
        if (!sent.size) continue;
        try {
          const raw = await timed("llm", () =>
            call(
              "imageBatch",
              parts,
              c.gemini.prompt +
                " Each image has its own target lang. Write its alt ONLY in that language. If unknown or unsupported, return alt null. Never fall back to English.",
            ),
          );
          const seen = new Set<string>();
          for (const item of raw.images) {
            if (seen.has(item.id) || !sent.has(item.id))
              throw new Error("Duplicate or unknown image response id");
            seen.add(item.id);
          }
          if (seen.size < sent.size)
            pending.push(
              `${sent.size - seen.size} batch image ids omitted; labelled fallbacks retained`,
            );
          for (const item of raw.images) {
            const e = sent.get(item.id);
            if (
              e &&
              item.decorative &&
              !imageName(e, c)?.source.startsWith("decorative:")
            ) {
              pending.push(
                `${e.selector}: needs description (UNFIXED); model-only decorative proposal requires human confirmation`,
              );
              continue;
            }
            if (
              e &&
              !item.decorative &&
              typeof item.alt === "string" &&
              !item.alt
                .toLowerCase()
                .match(/[\p{L}\p{M}]+/gu)
                ?.some(
                  (t: string) =>
                    t.length >=
                      (baseLanguage(elementLanguage(e, scan)) === "en"
                        ? 3
                        : 1) && !c.altQualityPolicy.genericWords.includes(t),
                )
            ) {
              pending.push(
                `${e.selector}: needs description (UNFIXED); generic model description rejected`,
              );
              continue;
            }
            if (e && !item.decorative && typeof item.alt === "string") {
              const ocr =
                evidence.find(
                  (p) =>
                    p.selector === e.selector && p.source.startsWith("OCR:"),
                )?.value ||
                (await readImageText(page, e, c, true)) ||
                "";
              const quality = gateModelAlt(item.alt, c, ocr, {
                ...imageContext(e, e.href ? destinationName(e.href) : null),
                language: elementLanguage(e, scan) || undefined,
              });
              if (quality.text === null) {
                pending.push(
                  `${e.selector}: cloud caption rejected (${quality.reason}); next provider or needs description`,
                );
                continue;
              }
              item.alt = quality.text;
              item.altSource = quality.source;
            }
            if (e && (item.decorative || typeof item.alt === "string"))
              set(
                e,
                "alt",
                item.decorative ? "" : item.alt,
                item.altSource ||
                  `${c.gemini.model}: actual rendered image${item.decorative ? " (decorative)" : ""}`,
                true,
              );
          }
        } catch (error) {
          pending.push(
            `Image batch: ${error instanceof Error ? error.message : "failed"}; context/filename fallbacks retained`,
          );
        }
        if (quotaExhausted || calls >= c.gemini.maxCalls) break;
      }
  }
  if (rankProvider("local") > rankProvider("gemini")) await localRun();
  if (quotaExhausted)
    pending.push(
      unavailableStatus === 429
        ? "Model free quota returned HTTP 429; remaining calls skipped. No paid fallback."
        : unavailableStatus === 503
          ? "Model service returned HTTP 503; remaining calls skipped, labelled rules retained. No paid fallback."
          : "Model response failed JSON/schema validation; remaining calls skipped, labelled rules retained.",
    );
  const spoken = ops.filter(
    (o): o is Extract<PatchOp, { op: "setAttribute" }> =>
      o.op === "setAttribute" &&
      ["alt", "aria-label", "title"].includes(o.name) &&
      !!o.value.trim(),
  );
  const languages = await identifyLanguages(
    spoken.map((o) => o.value),
    12,
  );
  for (const [i, op] of spoken.entries()) {
    const e = scan.elements.find((e) => e.selector === op.selector);
    const target = e ? elementLanguage(e, scan) : null;
    const copied =
      !!e &&
      [
        e.title,
        e.placeholder,
        e.context,
        e.text,
        e.figcaption,
        e.purposeText,
        e.linkText,
        e.productName,
        e.title && e.text ? e.title + " " + e.text : "",
      ].some((t) => t && t.includes(op.value));
    if (
      !repairLanguageMatches(
        op.value,
        target,
        languages[i],
        copied ||
          (baseLanguage(target) === "en" &&
            /^[\x20-\x7e]+$/.test(op.value) &&
            sourceProvider(
              evidence.find(
                (p) => p.selector === op.selector && p.attribute === op.name,
              )?.source || "",
            ) === "rules" &&
            englishRuleKeys.has(JSON.stringify(op))),
      ) &&
      !(op.name === "alt" && knownEnglishCaption(op.value, target, c))
    ) {
      ops.splice(ops.indexOf(op), 1);
      const record = evidence.findIndex(
        (p) => p.selector === op.selector && p.attribute === op.name,
      );
      if (record >= 0) evidence.splice(record, 1);
      pending.push(
        `${op.selector}: ${op.name} withheld; output language ${languages[i].candidate || "unknown"} is unverified for ${target || "unknown"}`,
      );
      for (const sample of samples.filter((s) => s.selector === op.selector)) {
        sample.accepted = false;
        sample.reason = "Output language gate rejected caption";
      }
    } else if (
      target &&
      baseLanguage(target) !==
        baseLanguage(scan.language?.language || scan.lang) &&
      !ops.some(
        (o) =>
          o.op === "setAttribute" &&
          o.selector === op.selector &&
          o.name === "lang",
      )
    ) {
      set(
        op.selector,
        "lang",
        target,
        "language of verified repair differs from document",
        false,
      );
    }
  }
  const rank = (o: PatchOp) =>
    o.op === "setAttribute"
      ? 0
      : o.op === "injectCSS" &&
          o.rules.some((r) =>
            r.declarations.some((d) => d.property === "color"),
          )
        ? 1
        : o.op === "injectCSS"
          ? 3
          : 2;
  ops.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.op === "setAttribute" && a.name === "lang" ? -1 : 0) -
        (b.op === "setAttribute" && b.name === "lang" ? -1 : 0),
  );
  const unique = [
    ...new Map(ops.map((op) => [JSON.stringify(op), op])).values(),
  ];
  if (unique.length > c.maxPatches)
    pending.push(
      `${unique.length - c.maxPatches} candidate operations exceed configured/runtime patch budget`,
    );
  // A page can have hundreds of foreign-language passages. Pair a required scope
  // with each functional name before spending the remaining budget on passages.
  const ordered: PatchOp[] = [],
    seen = new Set<PatchOp>();
  const push = (op: PatchOp) => {
    if (!seen.has(op)) {
      ordered.push(op);
      seen.add(op);
    }
  };
  for (const op of unique)
    if (
      op.op === "setAttribute" &&
      op.selector === "html" &&
      op.name === "lang"
    )
      push(op);
  for (const op of unique)
    if (
      op.op === "setAttribute" &&
      ["alt", "aria-label", "title"].includes(op.name)
    ) {
      const scope = unique.find(
        (o) =>
          o.op === "setAttribute" &&
          o.selector === op.selector &&
          o.name === "lang",
      );
      if (scope) push(scope);
      push(op);
    }
  for (const op of unique) push(op);
  const budgeted = limitRepairOps(ordered, c.maxPatches, pending);
  const spec: PatchSpec = {
    id: `url-${digest({ url: page.url(), ops: budgeted }).slice(0, 20)}`,
    version: 0,
    scope: {
      pathname: new URL(page.url()).pathname,
      search: new URL(page.url()).search,
    },
    ops: [],
  };
  const rejected: string[] = [];
  for (const op of budgeted) {
    const p = parsePatchSpec({ ...spec, ops: [op] });
    if (p.ok) {
      const clean = p.spec.ops[0];
      if (clean.op === "injectCSS") delete clean.css;
      spec.ops.push(clean);
    } else rejected.push(JSON.stringify(op) + ": " + p.error);
  }
  return {
    spec,
    pending,
    rejected,
    evidence,
    visionSamples: samples,
    llmCalls: calls + local.calls + translation.calls,
    fingerprints,
    writer:
      [
        ...new Set(
          evidence
            .filter(
              (e) =>
                e.source.startsWith("model (local)") ||
                e.source.startsWith(c.gemini.model + ":"),
            )
            .map((e) =>
              e.source.startsWith("model (local)")
                ? "local VLM " +
                  c.vision.local.model +
                  (e.source.includes("meaning-gated translation")
                    ? " + qwen2.5:3b native translation"
                    : "")
                : c.gemini.model,
            ),
        ),
      ].join(" + ") ||
      (evidence.some((e) => e.source.startsWith("OCR:"))
        ? "actual-image OCR + labelled deterministic rules"
        : "labelled deterministic rules; no validated model captions"),
  };
}
