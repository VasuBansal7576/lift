export * from "./core.ts";
import {
  languageCode,
  ownLanguageText,
  documentLanguageText,
  compatibleScript,
  languageConfig,
  identifyLanguage,
  scriptsIn,
  baseLanguage,
  type LanguageResult,
} from "./core.ts";
const letters = (text: string) => (text.match(/\p{L}/gu) || []).length;
import { loadModule } from "cld3-asm";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir, loadavg } from "node:os";
import { fileURLToPath } from "node:url";
import type { ElementEvidence, ScanSnapshot } from "../types.ts";

let cldFactory: ReturnType<typeof loadModule> | undefined;
function glotlid(texts: string[]): Promise<[string, number][][]> {
  const root = `${homedir()}/.cache/lift/s15-models`;
  const python = process.env.LIFT_LANGUAGE_PYTHON || `${root}/py312/bin/python`;
  const model =
    process.env.LIFT_GLOTLID_MODEL || `${root}/glotlid-v4-small.bin`;
  if (!existsSync(python) || !existsSync(model))
    return Promise.reject(Error("GlotLID local model/runtime missing"));
  if (loadavg()[0] > 8)
    return Promise.reject(
      Error("Machine load above 8; local detector deferred"),
    );
  return new Promise((resolve, reject) => {
    const child = spawn(
      "nice",
      [
        "-n",
        "15",
        python,
        fileURLToPath(new URL("./glotlid.py", import.meta.url)),
        model,
      ],
      {
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, OMP_NUM_THREADS: "1" },
      },
    );
    let data = "",
      error = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(Error("GlotLID timeout"));
    }, languageConfig.glotlidTimeoutMs);
    child.stdout.on("data", (chunk) => {
      data += chunk;
      if (data.length > 2_000_000) child.kill();
    });
    child.stderr.on("data", (chunk) => {
      error = (error + chunk).slice(-1000);
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0)
        return reject(Error("GlotLID local process failed: " + error));
      try {
        resolve(JSON.parse(data));
      } catch (e) {
        reject(e);
      }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(texts));
  });
}
export async function identifyLanguages(
  texts: string[],
  minLetters = languageConfig.minBlockLetters,
): Promise<LanguageResult[]> {
  if (texts.length > 1601) throw Error("Language batch exceeds 1601 samples");
  try {
    const values = await glotlid(texts);
    if (values.length !== texts.length) throw Error("GlotLID batch mismatch");
    const primary: LanguageResult[] = values.map((r, i) => {
      const candidate = languageCode(r[0]?.[0]);
      const score = r[0]?.[1] || 0,
        margin = score - (r[1]?.[1] || 0);
      const reliable =
        !!candidate &&
        letters(texts[i]) >= minLetters &&
        score >= languageConfig.minProbability &&
        margin >= languageConfig.minMargin;
      return {
        language: reliable ? candidate : null,
        candidate,
        reliable,
        score,
        margin,
        provider: "glotlid-v4-small",
        scripts: scriptsIn(texts[i]),
        reason: reliable ? undefined : "Short or low-confidence GlotLID result",
      };
    });
    // A reliable independent CLD3 agreement can corroborate a low-confidence primary guess.
    if (
      primary.some((r, i) => !r.reliable && letters(texts[i]) >= minLetters)
    ) {
      try {
        const factory = await (cldFactory ??= loadModule());
        const id = factory.create(0, 20000);
        try {
          return primary.map((r, i) => {
            if (r.reliable || letters(texts[i]) < minLetters) return r;
            const second = id.findLanguage(texts[i]);
            const candidate = languageCode(second.language);
            if (
              candidate &&
              second.is_reliable &&
              second.probability >= languageConfig.minProbability &&
              (!r.candidate ||
                baseLanguage(candidate) === baseLanguage(r.candidate))
            )
              return {
                ...r,
                language: candidate,
                candidate,
                reliable: true,
                provider: "cld3" as const,
                score: second.probability,
                reason:
                  "Low-confidence GlotLID corroborated by reliable CLD3 agreement",
              };
            return r;
          });
        } finally {
          id.dispose();
        }
      } catch {
        /* no corroboration: preserve abstention */
      }
    }
    return primary;
  } catch (error) {
    try {
      const factory = await (cldFactory ??= loadModule());
      const id = factory.create(0, 20000);
      try {
        return texts.map((text) => {
          const r = id.findLanguage(text);
          const candidate = languageCode(r.language);
          const reliable =
            !!candidate &&
            r.is_reliable &&
            r.probability >= languageConfig.minProbability &&
            letters(text) >= minLetters;
          return {
            language: reliable ? candidate : null,
            candidate,
            reliable,
            score: r.probability,
            margin: 0,
            provider: "cld3",
            scripts: scriptsIn(text),
            reason: `GlotLID unavailable; CLD3 fallback${reliable ? "" : "; uncertain"}`,
          };
        });
      } finally {
        id.dispose();
      }
    } catch {
      return texts.map((text) => ({
        ...identifyLanguage(text, minLetters),
        reason: `GlotLID and CLD3 unavailable; conservative franc fallback`,
      }));
    }
  }
}
export async function analyseLanguages(
  scan: Pick<ScanSnapshot, "elements" | "lang" | "documentText"> & {
    title?: string;
  },
) {
  const text = documentLanguageText(scan);
  const own = scan.elements.map(ownLanguageText);
  const contexts = [
    ...new Set(
      scan.elements.map((e) => e.languageContext || e.context).filter(Boolean),
    ),
  ];
  const samples = [text, ...own, ...contexts];
  const results: LanguageResult[] = [];
  for (let i = 0; i < samples.length; i += 1601)
    results.push(
      ...(await identifyLanguages(
        samples.slice(i, i + 1601),
        languageConfig.minBlockLetters,
      )),
    );
  const [document, ...rest] = results;
  if (letters(text) < languageConfig.minDocumentLetters) {
    document.language = null;
    document.reliable = false;
  }
  const scoped = new Map(contexts.map((t, i) => [t, rest[own.length + i]]));
  scan.elements.forEach((e, i) => {
    const local = rest[i],
      context = scoped.get(e.languageContext || e.context);
    e.language = local.reliable
      ? local
      : context?.reliable && compatibleScript(own[i], context.language)
        ? {
            ...context,
            reason:
              "Language of author navigation/form context; own text is short",
          }
        : local;
  });
  return document;
}
