/** Reproduce the pinned pre-S11 engine without changing the caller's checkout. */
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  symlinkSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
export async function baselineEngine() {
  const revision = "8c55338";
  const dir = mkdtempSync(join(tmpdir(), "lift-s11-baseline-"));
  const files = execFileSync(
    "git",
    [
      "ls-tree",
      "-r",
      "--name-only",
      revision,
      "fixer",
      "shared",
      "runtime",
      "orchestrator",
    ],
    { encoding: "utf8" },
  )
    .trim()
    .split("\n");
  try {
    for (const file of files) {
      if (!/\.(?:ts|js|json)$/.test(file)) continue;
      const target = join(dir, file);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(
        target,
        execFileSync("git", ["show", `${revision}:${file}`], {
          maxBuffer: 4 * 1024 * 1024,
        }),
      );
    }
    writeFileSync(join(dir, "package.json"), '{"type":"module"}');
    symlinkSync(resolve("node_modules"), join(dir, "node_modules"), "dir");
    writeFileSync(
      join(dir, "fixer/profile.ts"),
      readFileSync(new URL("../../fixer/profile.ts", import.meta.url)),
    );
    const edit = (file: string, change: (s: string) => string) => {
      const path = join(dir, "fixer", file);
      writeFileSync(path, change(readFileSync(path, "utf8")));
    };
    edit("evaluate.ts", (s) => {
      s = 'import { profile, timed } from "./profile.ts";\n' + s;
      s = s.replace(
        "export async function evaluateUrl(",
        "async function evaluateUrlImpl(",
      );
      s = s.replaceAll(
        "await navigateHtml(page, url, c)",
        'await timed("navigation", () => navigateHtml(page, url, c))',
      );
      s = s.replaceAll(
        "await taskProbe(page, c, caption)",
        'await timed("task_probes", () => taskProbe(page, c, caption))',
      );
      s = s.replaceAll(
        "await hoverProbe(page, c)",
        'await timed("heuristics_hover", () => hoverProbe(page, c))',
      );
      s = s
        .replace(
          "await writeSpec(\n",
          'await timed("spec_building", () => writeSpec(\n',
        )
        .replace("      output,\n    ) : {", "      output,\n    )) : {");
      s = s.replace(
        "await stableAxe(page, c);\n    const afterResponse",
        'await timed("gate_rescan", () => stableAxe(page, c));\n    const afterResponse',
      );
      return (
        s +
        "\nexport async function evaluateUrl(...args: Parameters<typeof evaluateUrlImpl>) { const {value,data}=await profile(()=>evaluateUrlImpl(...args));(value as any).timing=data;return value;}\n"
      );
    });
    edit(
      "scan.ts",
      (s) =>
        'import {timed} from "./profile.ts";\n' +
        s
          .replace(
            "await new AxeBuilder({ page }).analyze()",
            'await timed("axe",()=>new AxeBuilder({page}).analyze())',
          )
          .replace(
            "await page.evaluate(collectDom, { ...c, findings })",
            'await timed("heuristics_dom",()=>page.evaluate(collectDom,{...c,findings}))',
          ),
    );
    const engine = await import(
      pathToFileURL(join(dir, "fixer/evaluate.ts")).href
    );
    const config = await import(
      pathToFileURL(join(dir, "fixer/config.ts")).href
    );
    return {
      evaluateUrl: engine.evaluateUrl,
      loadConfig: config.loadConfig,
      close: () => rmSync(dir, { recursive: true, force: true }),
    };
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}
