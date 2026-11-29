import { describe, it, expect } from "vitest";
import { createServer, request } from "node:http";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Script } from "node:vm";
import { chromium } from "@playwright/test";
import { loadConfig } from "../../fixer/config.ts";
import { evaluateUrl } from "../../fixer/evaluate.ts";
import { serveInstant } from "../../fixer/instant.ts";
import { renderReport } from "../../fixer/report.ts";
describe("serial reusable audit context", () => {
  it("clears cookies/storage, removes per-scan policy routes, and derives speech from the actual repaired tree", async () => {
    const cookies: string[] = [];
    const server = createServer((req, res) => {
      if (req.url === "/robots.txt") return res.end("User-agent: *\nAllow: /");
      if (req.url === "/two") cookies.push(req.headers.cookie || "");
      res.setHeader("Content-Type", "text/html");
      res.end(
        `<!doctype html><html lang="en"><title>Independent audit</title><body><main><h1>Newsletter</h1><label for="mail">Your email</label><input id="mail"><button title="Continue"></button><p id="state">clean</p><script>${req.url === "/one" ? "localStorage.setItem('old','yes');document.cookie='old=yes; path=/';" : "document.getElementById('state').textContent=localStorage.getItem('old')?'contaminated':'clean';"}</script></main></body></html>`,
      );
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const dir = mkdtempSync(join(tmpdir(), "lift-s11-")),
      browser = await chromium.launch();
    const context = await browser.newContext({
      bypassCSP: true,
      serviceWorkers: "block",
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    const c = loadConfig();
    Object.assign(c, {
      allowLocal: true,
      stepMs: 0,
      settleMs: 20,
      keyboardSteps: 4,
    });
    c.fingerprints.path = join(dir, "library.json");
    c.gemini.enabled = false;
    c.vision.local.enabled = false;
    try {
      await evaluateUrl(origin + "/one", c, join(dir, "one"), browser, {
        record: false,
        context,
      });
      expect(context.pages()).toHaveLength(0);
      const result = await evaluateUrl(
        origin + "/two",
        c,
        join(dir, "two"),
        browser,
        { record: false, context, hear: process.platform === "darwin" },
      );
      expect(context.pages()).toHaveLength(0);
      expect(cookies.every((c) => c === "")).toBe(true);
      expect(result.before.tree).toContain("clean");
      expect(result.before.tree).not.toContain("contaminated");
      expect(result.gate.passed).toBe(true);
      expect(result.before.reading?.source).toBe(
        "Chromium CDP Accessibility.getFullAXTree",
      );
      expect(result.after.reading?.transcript).toContain("Continue, button");
      expect(result.timing?.calls.axe).toBeGreaterThanOrEqual(8);
      if (result.hear) {
        expect(
          readFileSync(join(dir, "two", result.hear.before!.audio))
            .subarray(0, 4)
            .toString(),
        ).toBe("RIFF");
        expect(
          readFileSync(
            join(dir, "two", result.hear.after!.transcript),
            "utf8",
          ).trim(),
        ).toBe(result.after.reading!.transcript);
        const html = renderReport(result, { controls: false });
        expect(html).toContain("Hear your page ▶");
        expect(html).toContain('id="approve" disabled');
        expect(html).toContain("Audio amplitude waveform");
      }
    } finally {
      await browser.close();
      await new Promise<void>((ok) => server.close(() => ok()));
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);
});
describe("instant public entry security", () => {
  it("requires loopback host, exact origin/session, and refuses private URLs", async () => {
    const dir = mkdtempSync(join(tmpdir(), "lift-instant-"));
    const app = await serveInstant(loadConfig(), dir, 4336);
    try {
      const home = await fetch(app.url),
        html = await home.text();
      expect(html).toContain("Scan & hear my page");
      new Script(html.match(/<script>([\s\S]*?)<\/script>/)![1]);
      expect(
        await new Promise<number | undefined>((ok, fail) => {
          request(app.url, { headers: { Host: "example.com" } }, (r) => {
            r.resume();
            ok(r.statusCode);
          })
            .on("error", fail)
            .end();
        }),
      ).toBe(403);
      expect(
        (await fetch(app.url + "/api/scan", { method: "POST", body: "{}" }))
          .status,
      ).toBe(403);
      const { token } = (await fetch(app.url + "/api/session").then((r) =>
        r.json(),
      )) as { token: string };
      const response = await fetch(app.url + "/api/scan", {
        method: "POST",
        headers: {
          Origin: app.url,
          "X-Lift-Token": token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url: "http://127.0.0.1:1/" }),
      });
      expect(await response.text()).toContain("Private network URLs");
    } finally {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);
});
