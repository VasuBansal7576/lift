/** Cross-platform live proof terminal. Capture this fresh browser tab, never the desktop.
 * The terminal renders bytes from one owned POSIX PTY; it cannot fabricate output.
 * npm run selfhost:record -- --port 4123
 */
import { spawn } from "node:child_process";
import { createServer, type ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { assertNoServerKeyVisible } from "../selfhost/src/redact.ts";
import { loadSelfhostEnv, readSelfhostSecrets } from "../selfhost/src/env.ts";
import { REPO_ROOT } from "../selfhost/src/paths.ts";

export async function startProofTerminal(port = 4123) {
  const env = loadSelfhostEnv();
  const privateValues = [env.serverKey, env.adminToken, env.bootstrapPassword,
    ...Object.entries(readSelfhostSecrets()).filter(([key]) => /PASSWORD|SECRET/.test(key)).map(([, value]) => value),
  ].filter(Boolean);
  const child = spawn("python3", ["-u", "scripts/pty-bridge.py"], {
    cwd: REPO_ROOT, env: { ...process.env, LIFT_RECORD_HARNESS: "1" }, stdio: ["pipe", "pipe", "pipe"],
  });
  const clients = new Set<ServerResponse>();
  const history: string[] = [];
  let tail = "";
  let leaked = false;
  const lines = createInterface({ input: child.stdout });
  lines.on("line", (line) => {
    const data = Buffer.from(JSON.parse(line).output, "base64").toString("utf8");
    const scanned = tail + data;
    tail = scanned.slice(-8192);
    try {
      assertNoServerKeyVisible(scanned);
      if (privateValues.some((secret) => scanned.includes(secret))) throw new Error("configured private credential visible");
    } catch {
      leaked = true;
      child.kill("SIGTERM");
      for (const client of clients) client.end();
      return;
    }
    history.push(data);
    for (const client of clients) client.write(`data: ${JSON.stringify(data)}\n\n`);
  });
  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? "/", `http://127.0.0.1:${port}`).pathname;
    if (path === "/status") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: !leaked, alive: child.exitCode === null, bytes: history.join("").length }));
    } else if (path === "/events") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      for (const data of history) res.write(`data: ${JSON.stringify(data)}\n\n`);
      clients.add(res);
      req.on("close", () => clients.delete(res));
    } else if (path === "/input" && req.method === "POST") {
      // Only this loopback page can send input. Never accept a cross-origin form.
      if (req.headers.origin !== `http://127.0.0.1:${(server.address() as {port:number}).port}` || leaked) { res.writeHead(403).end(); return; }
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c);
      const input = Buffer.concat(chunks).toString();
      if (input.length > 8192) { res.writeHead(413).end(); return; }
      child.stdin.write(`${JSON.stringify({ input: Buffer.from(input).toString("base64") })}\n`);
      res.end("ok");
    } else if (path === "/xterm.js" || path === "/xterm.css") {
      res.setHeader("Content-Type", path.endsWith("css") ? "text/css" : "text/javascript");
      res.end(readFileSync(resolve(REPO_ROOT, path.endsWith("css") ? "node_modules/@xterm/xterm/css/xterm.css" : "node_modules/@xterm/xterm/lib/xterm.js")));
    } else {
      res.setHeader("Content-Type", "text/html");
      res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Lift · live proof terminal</title>
<link rel="stylesheet" href="/xterm.css"><style>body{background:#151821;color:#eee;margin:24px;font:18px system-ui}h1{font-size:22px}#terminal{border:1px solid #627080;padding:16px}small{color:#bbc4d0}</style>
<h1>Lift · live local terminal</h1><p>Actual PTY output. Local development only. SIMULATED conversions.</p><div id="terminal"></div><p><small>Record with a fresh browser profile. Approval typed by the recording harness is disclosed by the workflow.</small></p>
<script src="/xterm.js"></script><script>
const terminal=new Terminal({cols:112,rows:34,fontSize:16,cursorBlink:true,theme:{background:'#151821'}});
terminal.open(document.getElementById('terminal'));terminal.focus();
const send=data=>fetch('/input',{method:'POST',body:data});terminal.onData(send);
new EventSource('/events').onmessage=event=>terminal.write(JSON.parse(event.data));
// Real paced input to the PTY. Output remains the shell's own echo.
window.typeCommand=async text=>{for(const ch of text){await send(ch);await new Promise(r=>setTimeout(r,100))}await send('\\r')};
</script></html>`);
    }
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  return { server, child, close: async () => {
    child.kill("SIGTERM");
    for (const client of clients) client.end();
    await new Promise<void>((done) => server.close(() => done()));
  } };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const pos = process.argv.indexOf("--port");
  const session = await startProofTerminal(pos >= 0 ? Number(process.argv[pos + 1]) : 4123);
  process.stdout.write("Live PTY proof terminal http://127.0.0.1:4123\n");
  for (const sig of ["SIGTERM", "SIGINT"] as const) process.once(sig, () => { void session.close().then(() => process.exit(0)); });
}
