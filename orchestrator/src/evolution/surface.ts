import { checkPageRepairLanguages } from "../../../fixer/languages/patch-gate.ts";
import { RUNTIME_MODULES } from "../../../shared/runtime-modules.ts";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import type { PatchSpec, CssSelector } from "../../../shared/patch-spec.ts";
import { REPO_ROOT } from "../paths.ts";
import type { TaskContract } from "./config.ts";

/** Serve only the existing allowlisted runtime modules, even on a foreign origin. */
export async function installRuntime(page: Page): Promise<void> {
  await page.addInitScript({ path: resolve(REPO_ROOT, "runtime/activation-observer.js") });
  await page.route("**/__lift-evolution-runtime/*.js", async (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop()!;
    if (!RUNTIME_MODULES.includes(name))
      return route.abort();
    await route.fulfill({
      contentType: "text/javascript",
      body: readFileSync(resolve(REPO_ROOT, "runtime", name), "utf8"),
    });
  });
}
export async function applyOnSurface(
  page: Page,
  spec: PatchSpec,
): Promise<{ ok: boolean; error?: string }> {
  const languageIssues = await checkPageRepairLanguages(page, spec);
  if (languageIssues.length) return { ok: false, error: languageIssues.join("; ") };
  return page.evaluate(async (value) => {
    const runtime = await import(
      new URL("/__lift-evolution-runtime/runtime.js", location.origin).href
    );
    const result = runtime.applyPatchSpec(value);
    return { ok: result.ok, error: result.error };
  }, spec);
}
export async function openTask(page: Page, task: TaskContract): Promise<void> {
  for (const selector of task.entry)
    await page.locator(selector).click({ timeout: 2000 });
}
export interface SurfaceNode {
  selector: string;
  lang?: string;
  css: CssSelector;
  tag: string;
  type: string;
  text: string;
  label: string;
  placeholder: string;
  role: string;
  action: boolean;
  background: string;
  color: string;
  leaf: boolean;
  allowedOps: string[];
  hint: string;
  width: number;
  height: number;
}
/** No values, URLs, cookies or arbitrary HTML enter the mutator prompt. */
export async function observeSurface(
  page: Page,
  task: TaskContract,
): Promise<SurfaceNode[]> {
  return page.evaluate(
    (contract) =>
      Array.from(
        new Set([
          ...document.querySelectorAll(
            "input,select,textarea,button,a,[role=button],p,h1,h2,label,form,fieldset",
          ),
          ...[...contract.entry, contract.submit].flatMap((s) =>
            Array.from(document.querySelectorAll(s)),
          ),
        ]),
      )
        .filter((el) => el.getBoundingClientRect().width > 0)
        .slice(0, 100)
        .map((el) => {
          const h = el as HTMLElement;
          const classes = Array.from(el.classList)
            .filter((c) => /^[a-zA-Z_][\w-]*$/.test(c))
            .slice(0, 3);
          const id = /^[a-zA-Z_][\w-]*$/.test(el.id) ? el.id : "";
          const css = id
            ? { id }
            : {
                tag: el.tagName.toLowerCase(),
                ...(classes.length ? { classes } : {}),
              };
          const selector = id
            ? `#${id}`
            : `${el.tagName.toLowerCase()}${classes.map((c) => `.${c}`).join("")}`;
          const input = el as HTMLInputElement;
          const box = el.getBoundingClientRect();
          return {
            selector,
            lang: el.closest("[lang]")?.getAttribute("lang") || document.documentElement.lang,
            css,
            tag: el.tagName.toLowerCase(),
            type: input.type || "",
            text: (h.innerText || "").slice(0, 160),
            label:
              el.getAttribute("aria-label") ||
              (input.labels
                ? Array.from(input.labels)
                    .map((l) => l.innerText)
                    .join(" ")
                : ""),
            placeholder: input.placeholder || "",
            role: el.getAttribute("role") || "",
            action: [...contract.entry, contract.submit].some((s) =>
              el.matches(s),
            ),
            background: getComputedStyle(el).backgroundColor,
            color: getComputedStyle(el).color,
            leaf: el.children.length === 0,
            allowedOps: ["input", "select", "textarea"].includes(
              el.tagName.toLowerCase(),
            )
              ? ["wrapLabel"]
              : el.tagName.toLowerCase() === "form"
                ? []
                : [
                    "injectCSS",
                    "setAttribute",
                    ...(el.children.length === 0 ? ["setText"] : []),
                    ...(["DIV", "SPAN"].includes(el.tagName)
                      ? ["promoteToControl"]
                      : []),
                  ],
            hint: (el.previousElementSibling?.textContent || "")
              .trim()
              .slice(0, 160),
            width: box.width,
            height: box.height,
          };
        }),
    task,
  );
}
