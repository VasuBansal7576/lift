import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { loadavg } from "node:os";
import { chromium, type Browser, type BrowserContext } from "@playwright/test";
import { evaluateUrl } from "./evaluate.ts";
import { renderReport } from "./report.ts";
import { serveReport } from "./server.ts";
import { stripSecretsFromText } from "../orchestrator/src/secrets.ts";
import type { FixerConfig, SiteResult } from "./types.ts";
const home = String.raw`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lift · hear your page</title><style>:root{font:18px/1.5 system-ui;color:#142d38;background:#f3f8f5}*{box-sizing:border-box}body{max-width:1000px;margin:8vh auto;padding:32px}h1{font-size:clamp(40px,6vw,76px);line-height:1.05;letter-spacing:-.04em}p{max-width:720px}form{display:flex;gap:12px;flex-wrap:wrap}label{width:100%;font-weight:600}input{flex:1;min-width:200px;padding:18px;font:inherit;border:2px solid #59736b;border-radius:12px}button,a.action{font:inherit;border:0;border-radius:12px;background:#194b3d;color:white;padding:18px 24px;cursor:pointer;min-height:52px}button:disabled{opacity:.6}a{color:#194b3d}a.action{display:inline-block}input:focus-visible,button:focus-visible,a:focus-visible{outline:3px solid #174cdf;outline-offset:4px}li{padding:8px 0}#result{padding:20px 0}.tag{font-size:14px;letter-spacing:.1em;text-transform:uppercase}#events{padding-left:24px}strong{font-weight:650}</style><body><p class="tag">Lift / local read-only preview / zero traffic</p><h1>Your page.<br>Fewer barriers.</h1><p>Paste a public URL. Hear its real accessibility tree, review detected barriers, and see repairs tested against a full safety gate.</p><form><label for="url">Website URL</label><input id="url" type="url" required placeholder="https://your-website.com" autocomplete="off"><button>Scan & hear my page</button></form><ol id="events" role="log" aria-live="polite"></ol><div id="result" role="status"></div><p><small>No forms are submitted. This is an automated preview, not compliance certification or a real screen-reader test. Dynamic pages can be withheld by the gate.</small></p><script>
const form=document.querySelector('form'),button=document.querySelector('button'),events=document.getElementById('events'),result=document.getElementById('result');
form.onsubmit=async e=>{e.preventDefault();button.disabled=true;events.replaceChildren();result.replaceChildren();try{const session=await fetch('/api/session').then(r=>r.json());const res=await fetch('/api/scan',{method:'POST',headers:{'Content-Type':'application/json','X-Lift-Token':session.token},body:JSON.stringify({url:document.getElementById('url').value})});if(!res.ok)throw new Error((await res.json()).error);const reader=res.body.getReader(),decoder=new TextDecoder();let buffer='';const consume=line=>{if(!line)return;const event=JSON.parse(line);if(event.error)throw new Error(event.error);if(event.stage){const li=document.createElement('li');li.textContent=(event.elapsedMs/1000).toFixed(1)+'s · '+({barriers:'Automated rule/node findings: '+event.axeFindings+' · heuristic review suggestions: '+event.heuristicSuggestions,candidate:'Candidate repairs prepared: '+event.findings,gate:'Full safety gate: '+event.gate}[event.stage]||event.stage);events.append(li);}if(event.report){const p=document.createElement('p');p.textContent=event.message;const a=document.createElement('a');a.className='action';a.href=event.report;a.textContent='Hear your page & review preview →';result.append(p,a);}};while(true){const {done,value}=await reader.read();buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});let i;while((i=buffer.indexOf('\n'))>=0){consume(buffer.slice(0,i));buffer=buffer.slice(i+1);}if(done){consume(buffer);break;}}}catch(error){result.textContent=error.message+' · No success claimed.';}finally{button.disabled=false;}};
</script></body></html>`;
export async function serveInstant(
  c: FixerConfig,
  outDir: string,
  port = 4320,
  controls = false,
) {
  if (!Number.isInteger(port) || port < 4320 || port > 4338)
    throw new Error("S11 port must be 4320..4338");
  if (c.allowLocal)
    throw new Error("Instant public URL entry requires allowLocal:false");
  const base = resolve(outDir);
  mkdirSync(base, { recursive: true });
  const origin = `http://127.0.0.1:${port}`,
    token = randomBytes(24).toString("hex");
  const results = new Map<string, { result: SiteResult; dir: string }>();
  let busy = false,
    browser: Browser | undefined,
    context: BrowserContext | undefined;
  let owner: Awaited<ReturnType<typeof serveReport>> | undefined;
  const server = createServer(async (req, res) => {
    const json = (status: number, data: unknown) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    if (req.headers.host !== `127.0.0.1:${port}`)
      return json(403, { error: "Invalid Host" });
    const path = new URL(req.url || "/", origin).pathname;
    if (path === "/api/session" && req.method === "GET")
      return json(200, { token });
    if (path === "/api/scan") {
      const sent = String(req.headers["x-lift-token"] || "");
      if (
        req.method !== "POST" ||
        req.headers.origin !== origin ||
        sent.length !== token.length ||
        !timingSafeEqual(Buffer.from(sent), Buffer.from(token))
      )
        return json(403, { error: "Same-origin session required" });
      if (busy)
        return json(409, {
          error: "Another scan is running. Wait for it to finish",
        });
      if (loadavg()[0] > 8)
        return json(503, {
          error: "Computer busy; wait for the current work to finish and retry",
        });
      busy = true;
      const requestStarted = performance.now();
      try {
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 4096) throw new Error("URL request too large");
        }
        const { url } = JSON.parse(body);
        if (typeof url !== "string" || url.length > 2048)
          throw new Error("Enter a public HTTP(S) URL");
        const id = randomBytes(8).toString("hex"),
          dir = join(base, id);
        res.writeHead(200, {
          "Content-Type": "application/x-ndjson",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        const emit = (data: unknown) => res.write(JSON.stringify(data) + "\n");
        // Reuse a single browser and context; evaluateUrl clears cookies and target-origin storage between jobs.
        const setupStarted = performance.now();
        browser ||= await chromium.launch({ headless: true });
        context ||= await browser.newContext({
          viewport: { width: 1280, height: 800 },
          bypassCSP: true,
          serviceWorkers: "block",
          reducedMotion: "reduce",
        });
        const setupMs = performance.now() - setupStarted;
        const result = await evaluateUrl(url, c, dir, browser, {
          record: false,
          hear: process.platform === "darwin",
          context,
          onProgress: (event) =>
            emit({ ...event, elapsedMs: performance.now() - requestStarted }),
        });
        if (result.timing) {
          result.timing.auditMs = result.timing.totalMs;
          result.timing.scope = "request";
          result.timing.stagesMs.browser_setup = setupMs;
          result.timing.calls.browser_setup = 1;
          result.timing.totalMs = performance.now() - requestStarted;
        }
        results.set(id, { result, dir });
        writeFileSync(join(dir, "config.json"), JSON.stringify(c, null, 2));
        let report = `/runs/${id}/report.html`,
          message = result.gate.passed
            ? "Gated local preview ready. Zero traffic has been configured."
            : "Safety gate withheld rollout. Review the findings and original-page audio.";
        if (controls) {
          try {
            if (owner) {
              const closed = new Promise<void>((ok) =>
                owner!.server.once("close", ok),
              );
              owner.close();
              await closed;
              owner = undefined;
            }
            owner = await serveReport(
              result,
              c,
              join(dir, "result.json"),
              port + 1,
            );
            report = owner.url;
            message =
              "Owner review ready. Approve rechecks the live page; Undo restores control.";
          } catch (error) {
            message +=
              " Approval controls unavailable: " +
              stripSecretsFromText(String(error));
          }
        }
        const reportStarted = performance.now();
        writeFileSync(
          join(dir, "report.html"),
          renderReport(result, { controls: false }),
        );
        if (result.timing) {
          result.timing.stagesMs.report = performance.now() - reportStarted;
          result.timing.calls.report = 1;
          result.timing.totalMs = performance.now() - requestStarted;
        }
        writeFileSync(
          join(dir, "result.json"),
          JSON.stringify(result, null, 2),
        );
        writeFileSync(
          join(dir, "report.html"),
          renderReport(result, { controls: false }),
        );
        emit({ report, message, timing: result.timing });
        res.end();
      } catch (error) {
        const message = stripSecretsFromText(
          error instanceof Error ? error.message : "Scan failed",
        );
        if (res.headersSent) {
          res.write(JSON.stringify({ error: message }) + "\n");
          res.end();
        } else json(422, { error: message });
      } finally {
        busy = false;
      }
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD")
      return json(405, { error: "Read-only route" });
    if (path === "/") {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      return res.end(home);
    }
    const match = path.match(/^\/runs\/([a-f0-9]{16})\/([^/]+)$/),
      run = match && results.get(match[1]);
    if (!match || !run) return json(404, { error: "Not found" });
    const name = match[2],
      r = run.result;
    const allowed = new Set([
      "report.html",
      "before.png",
      "after.png",
      "visual-diff.png",
      r.hear?.before?.audio,
      r.hear?.before?.transcript,
      r.hear?.after?.audio,
      r.hear?.after?.transcript,
      ...(r.visionSamples || []).map((s) => s.image),
    ]);
    if (!allowed.has(name)) return json(404, { error: "Not found" });
    try {
      const data = readFileSync(join(run.dir, name));
      res.writeHead(200, {
        "Content-Type": name.endsWith(".html")
          ? "text/html; charset=utf-8"
          : name.endsWith(".wav")
            ? "audio/wav"
            : name.endsWith(".txt")
              ? "text/plain; charset=utf-8"
              : "image/png",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(data);
    } catch {
      json(404, { error: "Not found" });
    }
  });
  await new Promise<void>((ok, fail) => {
    server.once("error", fail);
    server.listen(port, "127.0.0.1", ok);
  });
  return {
    url: origin,
    server,
    async close() {
      owner?.close();
      await browser?.close();
      await new Promise<void>((ok) => server.close(() => ok()));
    },
  };
}
