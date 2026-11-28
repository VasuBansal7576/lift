import { RUNTIME_MODULES } from "../shared/runtime-modules.ts";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve, isAbsolute, relative } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { Window } from "happy-dom";
import { parsePatchSpec, type PatchSpec } from "../shared/patch-spec.ts";
import { serializeCss } from "../runtime/css-typed.js";
import { digest } from "./writer.ts";
import { ROOT } from "./config.ts";
import type { Approval } from "./server.ts";
import type { SiteResult } from "./types.ts";
export function approvedSpec(r: SiteResult, receipt: Approval): PatchSpec {
  const parsed = parsePatchSpec(r.spec);
  if (
    !parsed.ok ||
    !r.gate.passed ||
    receipt.revoked ||
    receipt.rollout <= 0 ||
    receipt.specDigest !== digest(r.spec) ||
    receipt.url !== r.finalUrl
  )
    throw new Error(
      "Export requires an active owner approval for this exact gated URL/spec",
    );
  return parsed.spec;
}
export function nativeHtml(
  html: string,
  spec: PatchSpec,
): { html: string; manual: string[] } {
  const doc = new Window().document;
  doc.write(html);
  const manual: string[] = [];
  for (const op of spec.ops) {
    if (op.op === "setAttribute") {
      const matches = doc.querySelectorAll(op.selector);
      if (matches.length !== 1) {
        manual.push(`${op.op} ${op.selector}: source did not match uniquely`);
        continue;
      }
      matches[0].setAttribute(op.name, op.value);
    } else if (op.op === "injectCSS") {
      const el = doc.createElement("style");
      el.textContent = serializeCss(
        op.rules as Parameters<typeof serializeCss>[0],
      );
      el.setAttribute("data-lift-source", spec.id);
      doc.head.append(el);
    } else
      manual.push(
        `${op.op}: runtime behaviour requires manual source translation`,
      );
  }
  return {
    html:
      (doc.doctype ? "<!DOCTYPE html>\n" : "") +
      doc.documentElement.outerHTML +
      "\n",
    manual,
  };
}
function gitDiff(before: string, after: string, file: string): string {
  const tmp = mkdtempSync(join(tmpdir(), "lift-export-"));
  try {
    writeFileSync(join(tmp, "before"), before);
    writeFileSync(join(tmp, "after"), after);
    const diff = spawnSync(
      "git",
      [
        "diff",
        "--no-index",
        "--no-ext-diff",
        "--",
        join(tmp, "before"),
        join(tmp, "after"),
      ],
      { encoding: "utf8" },
    );
    if (diff.status !== 0 && diff.status !== 1)
      throw new Error("git diff failed");
    return diff.stdout
      .replace(/^diff --git .*$/m, `diff --git a/${file} b/${file}`)
      .replace(/^--- .*$/m, `--- a/${file}`)
      .replace(/^\+\+\+ .*$/m, `+++ b/${file}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
export function exportApproved(
  r: SiteResult,
  receipt: Approval,
  outDir: string,
  source?: { repo: string; file: string },
) {
  const spec = approvedSpec(r, receipt),
    out = resolve(outDir);
  mkdirSync(out, { recursive: true });
  const safeJson = JSON.stringify({
    ...spec,
    ops: spec.ops.map((op) => {
      if (op.op === "injectCSS") {
        const { css, ...rest } = op;
        return rest;
      }
      return op;
    }),
  }).replace(/</g, "\\u003c");
  writeFileSync(join(out, "approved-spec.json"), JSON.stringify(spec, null, 2));
  for (const folder of [
    "shopify-assets",
    "wordpress/lift-approved/assets",
    "plain-runtime",
  ]) {
    const dir = join(out, folder);
    mkdirSync(dir, { recursive: true });
    for (const file of RUNTIME_MODULES)
      copyFileSync(join(ROOT, "runtime", file), join(dir, file));
    writeFileSync(
      join(dir, "approved.js"),
      `// Owner-approved, declarative Lift export. Review and test in staging.\nimport {applyPatchSpec} from './runtime.js';\nconst spec=${safeJson};\nconst run=()=>applyPatchSpec(spec);\nif(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run,{once:true});else run();\n`,
    );
  }
  writeFileSync(
    join(out, "shopify-theme.liquid"),
    `{% comment %} Upload shopify-assets/* to theme assets, review, then include FIRST in <head>, before application scripts. Preserve your CSP nonce policy. {% endcomment %}\n<script src="{{ 'activation-observer.js' | asset_url }}"></script>\n<script type="module" src="{{ 'approved.js' | asset_url }}"></script>\n`,
  );
  writeFileSync(
    join(out, "wordpress/lift-approved/lift-approved.php"),
    `<?php\n/**\n * Plugin Name: Lift Owner-Approved Accessibility Repairs\n * Description: Reviewed declarative repairs. Test in staging; this does not certify compliance.\n * Version: 0.1.0\n */\nif (!defined('ABSPATH')) { exit; }\nadd_action('wp_enqueue_scripts', function () { wp_enqueue_script('lift-activation-observer', plugins_url('assets/activation-observer.js', __FILE__), array(), '0.1.0', false); wp_enqueue_script('lift-approved', plugins_url('assets/approved.js', __FILE__), array('lift-activation-observer'), '0.1.0', true); }, 0);\nadd_filter('script_loader_tag', function ($tag, $handle, $src) { if ($handle !== 'lift-approved') { return $tag; } return '<script type="module" src="' . esc_url($src) . '"></script>'; }, 10, 3);\n`,
  );
  let manual: string[] = [];
  if (source) {
    const repo = resolve(source.repo),
      path = resolve(repo, source.file);
    if (
      isAbsolute(source.file) ||
      relative(repo, path).startsWith("..") ||
      !/^[-\w./]+\.html?$/.test(source.file)
    )
      throw new Error(
        "Source file must be a safe relative HTML path inside the supplied repo",
      );
    const status = spawnSync(
      "git",
      ["-C", repo, "rev-parse", "--show-toplevel"],
      { encoding: "utf8" },
    );
    if (status.status !== 0 || resolve(status.stdout.trim()) !== repo)
      throw new Error("Source must name a Git repository root");
    const before = readFileSync(path, "utf8"),
      native = nativeHtml(before, spec);
    manual = native.manual;
    writeFileSync(
      join(out, "source.patch"),
      gitDiff(before, native.html, source.file),
    );
    writeFileSync(
      join(out, "plain-html.diff"),
      gitDiff(before, native.html, source.file),
    );
    writeFileSync(join(out, "fixed.html"), native.html);
  } else {
    manual.push(
      "No source repo supplied. Plain HTML diff is a portable snippet insertion; inspect your document location.",
    );
    writeFileSync(
      join(out, "plain-html.diff"),
      '--- a/index.html\n+++ b/index.html\n@@ -1 +1,2 @@\n <head>\n+<script src="/lift/activation-observer.js"></script>\n@@ -2 +3,2 @@\n </body>\n+<script type="module" src="/lift/approved.js"></script>\n',
    );
  }
  writeFileSync(
    join(out, "PR.md"),
    `# Graduate owner-approved Lift repairs into source\n\nURL: ${r.finalUrl}\nSpec: ${spec.id}; SHA-256: ${digest(r.spec)}\nOwner approval: ${receipt.approvedAt}\n\nApplies evidence-based attribute fixes and guarded typed CSS. Review context-specific labels and image descriptions before shipping.\n\n## Validation\n\nAutomated scan gate: ${r.gate.passed}; new axe node/rule violations: ${r.metrics.new_violations_introduced}. Keyboard and accessibility-tree probes are simulations, not full journey or compliance certification. Run the same scan against your staging build after applying.\n\n## Manual translation / limits\n\n${manual.map((m) => "- " + m).join("\n") || "- No untranslated operations in this static HTML source."}\n\nApply source.patch with git apply --check, then git apply in a review branch; commit, push and open a GitHub PR using this body. Runtime snippets are a migration bridge, not native template rewrites. Native exports remove runtime safety backstops: review and test before merging.\n`,
  );
  return { out, spec: spec.id, manual };
}
