import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { ROOT } from "../fixer/config.ts";
export function reachServer(
  port = 4220,
  mediaDir = join(ROOT, "demo/reach"),
  reportsDir = resolve(ROOT, "artifacts/indian-index"),
) {
  const server = createServer((req, res) => {
    const u = new URL(req.url!, "http://127.0.0.1:" + port);
    let file: string | undefined;
    if (u.pathname === "/") file = join(ROOT, "demo/reach/shop.html");
    else if (u.pathname === "/speech.mp4") file = join(mediaDir, "speech.mp4");
    else if (u.pathname.startsWith("/runtime/")) {
      const name = u.pathname.slice(9);
      if (/^[a-z0-9.-]+\.js$/.test(name)) file = join(ROOT, "runtime", name);
    } else if (u.pathname.startsWith("/index/")) {
      const relative = decodeURIComponent(u.pathname.slice(7));
      const candidate = resolve(reportsDir, relative || "index.html");
      if (candidate.startsWith(resolve(reportsDir) + "/")) file = candidate;
    } else if (u.pathname === "/robots.txt") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("User-agent: *\nAllow: /\n");
      return;
    }
    if (!file || !existsSync(file)) {
      res.writeHead(404);
      res.end();
      return;
    }
    const ext = file.split(".").pop();
    res.writeHead(200, {
      "Content-Type":
        (
          {
            html: "text/html",
            js: "application/javascript",
            mp4: "video/mp4",
            png: "image/png",
            json: "application/json",
            vtt: "text/vtt",
          } as Record<string, string>
        )[ext!] || "text/plain",
      "Cache-Control": "no-store",
    });
    res.end(readFileSync(file));
  });
  return new Promise<ReturnType<typeof createServer>>((ok, no) => {
    server.once("error", no);
    server.listen(port, "127.0.0.1", () => ok(server));
  });
}
if (process.argv[1]?.endsWith("/reach-server.ts")) {
  await reachServer();
  console.log("Reach local demo http://127.0.0.1:4220");
}
