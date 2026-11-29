import { chromium, type Page } from "@playwright/test";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { CrawlPolicy } from "./policy.ts";
import { installRuntime, applyRuntime } from "./runtime.ts";
import {
  navigateHtml,
  installStableCapture,
  stableAxe,
  sameAxe,
  controlledVisualDiff,
  nodeInventory,
  newFindingOnNewNode,
  findingKey,
} from "./stability.ts";
import { taskProbe } from "./scan.ts";
import { newViolations } from "./evaluate.ts";
import {
  cssColorToRgb,
  serializeSelectorForQuery,
} from "../runtime/css-typed.js";
import {
  canonical,
  sha256,
  specHash,
  nativeBindingHash,
} from "../edge/lib/native.js";
import { digest } from "./writer.ts";
import { parsePatchSpec, type PatchSpec } from "../shared/patch-spec.ts";
import type { FixerConfig, SiteResult } from "./types.ts";
interface Target {
  selector: string;
  tag: string;
  attributes: [string, string][];
  text: string | null;
}
export interface NativeBundle {
  version: 1;
  origin: string;
  pathname: string;
  search: string;
  specDigest: string;
  htmlDigest: string;
  csp: string;
  staticDocument: boolean;
  staticCssDigest?: string;
  plan: { index: number; targets: Target[] }[];
  gate?: {
    passed: boolean;
    specDigest: string;
    htmlDigest: string;
    planDigest: string;
    bindingDigest: string;
    at: string;
    reason: string;
  };
}
async function target(page: Page, selector: string): Promise<Target> {
  const locator = page.locator(selector);
  if ((await locator.count()) !== 1)
    throw new Error("Native target must be unique");
  return locator.evaluate((el) => {
    const parts: string[] = [];
    let node: Element | null = el;
    while (node && !["html", "head", "body"].includes(node.localName)) {
      const index = [...node.parentElement!.children].indexOf(node) + 1;
      parts.unshift(`${node.localName}:nth-child(${index})`);
      node = node.parentElement;
    }
    if (!node) throw new Error("Detached native target");
    parts.unshift(node.localName);
    return {
      selector: parts.join(" > "),
      tag: el.localName,
      attributes: [...el.attributes]
        .map((a) => [a.name, a.value] as [string, string])
        .sort(([a], [b]) => a.localeCompare(b)),
      text: el.localName === "html" ? null : el.textContent || "",
    };
  });
}
export async function makeNativePlan(
  page: Page,
  spec: PatchSpec,
  html: string,
  url: string,
  csp = "",
): Promise<NativeBundle> {
  await page.evaluate("globalThis.__name ||= (fn) => fn");
  const parsed = parsePatchSpec(spec);
  if (!parsed.ok) throw new Error(parsed.error);
  const u = new URL(url),
    plan: NativeBundle["plan"] = [];
  const staticCss = await page.evaluate(() => {
    const capture =
      "*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important;caret-color:transparent!important}";
    const declarations = (style: CSSStyleDeclaration) =>
      [...style].every(
        (name) =>
          !/^(?:animation|transition)(?:-|$)/.test(name) &&
          !/(?:url|image-set|var|env)\(/i.test(style.getPropertyValue(name)),
      );
    for (const el of document.querySelectorAll("*")) {
      if (el.shadowRoot) return null;
      for (const a of el.attributes) {
        if (/^on/i.test(a.name)) return null;
        if (
          ["href", "xlink:href", "src", "action", "formaction"].includes(a.name)
        ) {
          try {
            if (new URL(a.value, document.baseURI).protocol === "javascript:")
              return null;
          } catch {}
        }
      }
      if ((el as HTMLElement).style && !declarations((el as HTMLElement).style))
        return null;
    }
    const css: string[] = [];
    for (const sheet of document.styleSheets) {
      if (
        sheet.ownerNode instanceof Element &&
        sheet.ownerNode.id === "lift-capture-motion" &&
        sheet.ownerNode.textContent === capture
      )
        continue;
      if (sheet.href) return null;
      try {
        for (const rule of sheet.cssRules) {
          if (
            !(rule instanceof CSSStyleRule) ||
            rule.selectorText.replace(/:root\b/g, "").includes(":") ||
            !declarations(rule.style)
          )
            return null;
          css.push(rule.cssText);
        }
      } catch {
        return null;
      }
    }
    return css;
  });
  for (const [index, op] of parsed.spec.ops.entries()) {
    if (op.op === "setAttribute")
      plan.push({ index, targets: [await target(page, op.selector)] });
    if (op.op === "injectCSS")
      plan.push({
        index,
        targets: await Promise.all(
          op.rules.map((r) =>
            target(page, serializeSelectorForQuery(r.selector)),
          ),
        ),
      });
  }
  return {
    version: 1,
    origin: u.origin,
    pathname: u.pathname,
    search: u.search,
    specDigest: await specHash(spec),
    htmlDigest: await sha256(html),
    csp,
    staticDocument: staticCss !== null && !/<script\b|<template\b/i.test(html),
    ...(staticCss
      ? { staticCssDigest: await sha256(canonical(staticCss)) }
      : {}),
    plan,
  };
}
/** Actual workerd HTMLRewriter, shared with the Worker. No happy-dom substitute. */
export async function nativeTransformer() {
  const source = `import {rewriteNative} from './edge/lib/native.js';export default {async fetch(request){try {const {html,bundle,spec,url}=await request.json();const result=await rewriteNative(html,bundle,spec,url,{requireGate:false,csp:bundle.csp});return Response.json(result);}catch(error){return Response.json({error:error.message},{status:422});}}};`;
  const bundled = await build({
    stdin: { contents: source, resolveDir: resolve(".") },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
  });
  const worker = new Miniflare(
    convertV4MiniflareOptions({
      host: "127.0.0.1",
      port: 4328,
      modules: true,
      script: bundled.outputFiles[0].text,
      compatibilityDate: "2025-11-27",
    }),
  );
  return {
    async transform(
      html: string,
      bundle: NativeBundle,
      spec: PatchSpec,
      url: string,
    ): Promise<{ html: string; spec: PatchSpec; nativeOps: number }> {
      const response = await worker.dispatchFetch("http://native.local/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html, bundle, spec, url }),
      });
      const value = (await response.json()) as any;
      if (!response.ok) throw new Error(value.error);
      return value;
    },
    close: () => worker.dispose(),
  };
}
export async function prepareNative(
  result: SiteResult,
  c: FixerConfig,
  outDir: string,
) {
  if (digest(c) !== result.configDigest)
    throw new Error(
      "Native gate configuration differs from scanned configuration",
    );
  if (!result.gate.passed || !result.spec.ops.length)
    throw new Error("A gated nonempty repair spec is required");
  const start = performance.now();
  mkdirSync(outDir, { recursive: true });
  const policy = new CrawlPolicy(c);
  await policy.allow(result.finalUrl, false);
  const browser = await chromium.launch();
  let worker: Awaited<ReturnType<typeof nativeTransformer>> | undefined;
  try {
    worker = await nativeTransformer();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      bypassCSP: true,
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    await policy.install(context);
    await installRuntime(context);
    await installStableCapture(context);
    const page = await context.newPage(),
      images: Buffer[] = [];
    let response = await navigateHtml(page, result.finalUrl, c);
    if (!response) throw new Error("Native source HTML unavailable");
    let html = new TextDecoder("utf-8", { fatal: true }).decode(
      await response.body(),
    );
    // Capture raw target preconditions before axe's temporary style probes can leave empty attributes.
    let bundle = await makeNativePlan(
      page,
      result.spec,
      html,
      result.finalUrl,
      response.headers()["content-security-policy"] || "",
    );
    let control = await stableAxe(page, c),
      stable = control.stable;
    images.push(
      await page.screenshot({
        path: join(outDir, "native-before.png"),
        animations: "disabled",
      }),
    );
    for (let i = 1; i < c.baselineSamples; i++) {
      response = await navigateHtml(page, result.finalUrl, c);
      html = new TextDecoder("utf-8", { fatal: true }).decode(
        await response!.body(),
      );
      bundle = await makeNativePlan(
        page,
        result.spec,
        html,
        result.finalUrl,
        response!.headers()["content-security-policy"] || "",
      );
      const next = await stableAxe(page, c);
      stable =
        stable &&
        next.stable &&
        sameAxe(control.snapshot.findings, next.snapshot.findings);
      control = next;
      images.push(await page.screenshot({ animations: "disabled" }));
    }
    const charset = response!
      .headers()
      ["content-type"]?.match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1];
    if (charset && !/^(?:utf-?8|us-ascii)$/i.test(charset))
      throw new Error("Native rewriting requires UTF-8 HTML");
    if (Buffer.byteLength(JSON.stringify(bundle)) > 262144)
      throw new Error(
        "Native bundle exceeds 256KB budget; guarded client route retained",
      );
    writeFileSync(
      join(outDir, "native-candidate.json"),
      JSON.stringify(bundle, null, 2),
    );
    writeFileSync(join(outDir, "native-source.html"), html);
    const rewritten = await worker.transform(
      html,
      bundle,
      result.spec,
      result.finalUrl,
    );
    const beforeTasks = await taskProbe(page, c);
    // Only the main document is replaced; all resources retain the crawl policy.
    const override = async (route: import("@playwright/test").Route) =>
      route.request().method() === "GET" &&
      route.request().isNavigationRequest()
        ? route.fulfill({
            status: 200,
            contentType: "text/html; charset=utf-8",
            body: rewritten.html,
          })
        : route.fallback();
    await page.route(result.finalUrl, override);
    await navigateHtml(page, result.finalUrl, c);
    await nodeInventory(page);
    const applied = await applyRuntime(page, rewritten.spec);
    await page.waitForTimeout(350);
    const after = await stableAxe(page, c),
      afterTasks = await taskProbe(page, c);
    const image = await page.screenshot({
      path: join(outDir, "native-after.png"),
      animations: "disabled",
    });
    const visual = controlledVisualDiff(
      { images, threshold: c.visualDiffThreshold },
      image,
      join(outDir, "native-diff.png"),
    );
    const introduced = newViolations(
      control.snapshot.findings,
      after.snapshot.findings,
    );
    const regressed = Object.entries(beforeTasks.tasks).some(
      ([key, t]) =>
        t.status === "passed" &&
        afterTasks.tasks[key as keyof typeof afterTasks.tasks].status !==
          "passed",
    );
    const reasons = [];
    if (!stable || !after.stable || visual.maskedPixels > c.maxVisualChange)
      reasons.push("Untreated or native document unstable");
    if (
      [...beforeTasks.findings, ...afterTasks.findings].some(
        (f) => f.rule === "probe-semantics-changing",
      )
    )
      reasons.push("Asynchronous focus/semantic changes; native task withheld");
    if (!applied.ok) reasons.push("Behavioural runtime rejected");
    if (introduced) reasons.push(`${introduced} new axe node/rule violations`);
    if (regressed) reasons.push("Read-only task regressed");
    if (visual.change > c.maxVisualChange) reasons.push("Visual gate exceeded");
    // Independent JS-disabled check: declarative ops must work without any Lift client script.
    const disabled = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      javaScriptEnabled: false,
      serviceWorkers: "block",
    });
    await policy.install(disabled);
    const plain = await disabled.newPage();
    await plain.route(result.finalUrl, override);
    await plain.goto(result.finalUrl, {
      waitUntil: "domcontentloaded",
      timeout: c.navigationTimeoutMs,
    });
    for (const binding of bundle.plan) {
      const op = result.spec.ops[binding.index];
      if (
        op.op === "setAttribute" &&
        (await plain
          .locator(binding.targets[0].selector)
          .getAttribute(op.name)) !== op.value
      )
        reasons.push("JS-disabled attribute missing");
    }
    for (const binding of bundle.plan) {
      const op = result.spec.ops[binding.index];
      if (op.op === "injectCSS")
        for (const [i, t] of binding.targets.entries()) {
          const color = op.rules[i].declarations.find(
            (d) => d.property === "color",
          )?.value;
          const computed = await plain
            .locator(t.selector)
            .evaluate((el) => getComputedStyle(el).color);
          if (
            JSON.stringify(cssColorToRgb(computed)) !==
            JSON.stringify(cssColorToRgb(String(color)))
          )
            reasons.push("JS-disabled native CSS missing");
        }
    }
    await plain.screenshot({ path: join(outDir, "native-js-disabled.png") });
    await disabled.close();
    bundle.gate = {
      passed: reasons.length === 0,
      specDigest: bundle.specDigest,
      htmlDigest: bundle.htmlDigest,
      planDigest: await sha256(canonical(bundle.plan)),
      bindingDigest: await nativeBindingHash(bundle),
      at: new Date().toISOString(),
      reason:
        reasons.join("; ") ||
        "Full stable axe, task, visual and JS-disabled declarative checks passed",
    };
    const evidence = {
      bundle,
      spec: result.spec,
      metrics: {
        totalMs: performance.now() - start,
        nativeOps: rewritten.nativeOps,
        clientOps: rewritten.spec.ops.length,
        introduced,
        visualChange: visual.change,
      },
      before: control.snapshot.findings,
      after: after.snapshot.findings,
    };
    writeFileSync(join(outDir, "native-source.html"), html);
    writeFileSync(
      join(outDir, "native-bundle.json"),
      JSON.stringify(bundle, null, 2),
    );
    writeFileSync(
      join(outDir, "native-evidence.json"),
      JSON.stringify(evidence, null, 2),
    );
    writeFileSync(
      join(outDir, "native-spec.json"),
      JSON.stringify(result.spec, null, 2),
    );
    return evidence;
  } finally {
    await browser.close();
    await worker?.close();
  }
}
