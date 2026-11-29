import type { Page } from "@playwright/test";
import type { PatchSpec } from "../../shared/patch-spec.ts";
import {
  identifyLanguages,
  baseLanguage,
  repairLanguageMatches,
  languageCode,
} from "./id.ts";
/** Evolution has its own writer; enforce the same spoken-language contract before it can apply. */
export async function checkPageRepairLanguages(
  page: Page,
  spec: PatchSpec,
): Promise<string[]> {
  const changes = spec.ops.flatMap((op) => {
    if (
      op.op === "setAttribute" &&
      ["alt", "aria-label", "title"].includes(op.name) &&
      op.value.trim()
    )
      return [{ selector: op.selector, text: op.value }];
    if ((op.op === "setText" || op.op === "wrapLabel") && op.text.trim())
      return [{ selector: op.selector, text: op.text }];
    return [];
  });
  const fragments = spec.ops.filter((op) => op.op === "insertHTML");
  if (fragments.length)
    changes.push(
      ...(await page.evaluate(
        (fragments) =>
          fragments.flatMap((op) => {
            const template = document.createElement("template");
            template.innerHTML = op.html;
            return [
              template.content.textContent || "",
              ...[
                ...template.content.querySelectorAll(
                  "[alt],[aria-label],[title]",
                ),
              ].flatMap((el) => [
                el.getAttribute("alt") || "",
                el.getAttribute("aria-label") || "",
                el.getAttribute("title") || "",
              ]),
            ]
              .filter((text) => text.trim())
              .map((text) => ({ selector: op.selector, text }));
          }),
        fragments,
      )),
    );
  const metadata = spec.ops.flatMap((op) =>
    op.op === "setAttribute" && op.name === "lang"
      ? [{ selector: op.selector, language: op.value }]
      : [],
  );
  if (!changes.length && !metadata.length) return [];
  const metadataText = await page.evaluate(
    (metadata) =>
      metadata.map((change) => {
        const el = document.querySelector(change.selector);
        return el === document.documentElement
          ? document.body.innerText.slice(0, 20000)
          : (
              el?.textContent ||
              el?.previousElementSibling?.textContent ||
              ""
            ).slice(0, 20000);
      }),
    metadata,
  );
  const metadataLanguages = await identifyLanguages(metadataText);
  const metadataIssues = metadata.flatMap((change, i) =>
    metadataLanguages[i].reliable &&
    baseLanguage(metadataLanguages[i].language) ===
      baseLanguage(change.language)
      ? []
      : [
          `language:${change.selector}: metadata change is unsupported by high-confidence text evidence`,
        ],
  );
  if (!changes.length) return metadataIssues;
  const observed = await page.evaluate(
    (changes) => ({
      document: document.body.innerText.slice(0, 20000),
      declared: document.documentElement.lang,
      nodes: changes.map((change) => {
        const el = document.querySelector(change.selector);
        const scope = el?.closest("[lang]");
        return {
          lang: scope?.getAttribute("lang") || "",
          scoped: scope !== document.documentElement,
          text: el?.textContent || "",
          context: el?.previousElementSibling?.textContent || "",
          title: el?.getAttribute("title") || "",
          placeholder: el?.getAttribute("placeholder") || "",
        };
      }),
    }),
    changes,
  );
  const [doc, ...local] = await identifyLanguages([
    observed.document,
    ...observed.nodes.map((n) => n.text || n.context),
  ]);
  const outputs = await identifyLanguages(
    changes.map((c) => c.text),
    12,
  );
  return [
    ...metadataIssues,
    ...changes.flatMap((change, i) => {
      const n = observed.nodes[i];
      const target =
        local[i].language ||
        (n.scoped ? languageCode(n.lang) : null) ||
        doc.language ||
        languageCode(observed.declared);
      const copied = [n.text, n.context, n.title, n.placeholder].some(
        (t) => t && t.includes(change.text),
      );
      return repairLanguageMatches(change.text, target, outputs[i], copied)
        ? []
        : [
            `language:${change.selector}: output ${baseLanguage(outputs[i].candidate) || "unknown"}, target ${target || "unknown"}; fail closed`,
          ];
    }),
  ];
}
