import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { parseIncomingUrl } from "../../shared/request-url.ts";
import { isInsideRoot } from "../../shared/fs-path.ts";
import type { EventLog } from "./log.ts";
import { UI_DIR } from "./paths.ts";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

export interface UiServer {
  port: number;
  url: string;
  close: () => Promise<void>;
}

export function startUiServer(
  log: EventLog,
  port: number,
  options: { screenshotRoot?: string } = {},
): Promise<UiServer> {
  const clients = new Set<{
    write: (chunk: string) => void;
    end: () => void;
  }>();
  log.on((event) => {
    const payload = `data: ${JSON.stringify({ event, state: log.livePayload() })}\n\n`;
    for (const client of clients) {
      try {
        client.write(payload);
      } catch {
        clients.delete(client);
      }
    }
  });

  const server = createServer(async (req, res) => {
    const url = parseIncomingUrl(req.url, `http://127.0.0.1:${port}`);
    if (!url) {
      res.writeHead(400);
      res.end("bad request");
      return;
    }
    const imageMatch = url.pathname.match(
      /^\/screenshots\/(g\d+)\/([a-z0-9-]+)\.png$/,
    );
    if (imageMatch && options.screenshotRoot) {
      const image = resolve(
        options.screenshotRoot,
        imageMatch[1],
        `${imageMatch[2]}.png`,
      );
      if (!isInsideRoot(resolve(options.screenshotRoot), image)) {
        res.writeHead(403);
        res.end();
        return;
      }
      try {
        res.writeHead(200, { "Content-Type": "image/png" });
        res.end(await readFile(image));
      } catch {
        res.writeHead(404);
        res.end();
      }
      return;
    }
    const approveMatch = url.pathname.match(/^\/approve\/(\d+)$/);
    if (approveMatch) {
      const id = Number(approveMatch[1]);
      const current = log.livePayload() as {
        flag?: { experimentId: number };
        phase?: string;
      };
      if (
        current.flag?.experimentId !== id ||
        current.phase !== "WAITING_FOR_HUMAN_APPROVAL"
      ) {
        res.writeHead(409);
        res.end("No approval-ready winner for this experiment");
        return;
      }
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(
        `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Approve Lift rollout</title><h1>Review experiment ${id}</h1><p>SIMULATED traffic. Review the gate and Flagsmith results before rollout.</p><p>On the owner's terminal, using the same Flagsmith environment as this run (--selfhost for shared local), run:</p><pre>npm run orch -- --approve ${id}</pre><p>Type <strong>APPROVE ${id}</strong> at the TTY. This link never bypasses human approval.</p><a href="/">Return to evidence</a></html>`,
      );
      return;
    }
    if (url.pathname === "/api/state") {
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(log.livePayload()));
      return;
    }
    if (url.pathname === "/api/stream") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
        Connection: "keep-alive",
      });
      res.write(`data: ${JSON.stringify({ state: log.livePayload() })}\n\n`);
      clients.add(res);
      req.on("close", () => {
        clients.delete(res);
      });
      return;
    }
    let relative = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const filePath = resolve(UI_DIR, relative);
    if (!isInsideRoot(UI_DIR, filePath)) {
      res.writeHead(403);
      res.end("forbidden");
      return;
    }
    try {
      const body = await readFile(filePath);
      res.writeHead(200, {
        "Content-Type": MIME[extname(filePath)] ?? "text/plain",
      });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  });

  return new Promise((resolveServer, reject) => {
    server.listen(port, "127.0.0.1", () => {
      const boundPort = (server.address() as { port: number }).port;
      resolveServer({
        port: boundPort,
        url: `http://127.0.0.1:${boundPort}/`,
        close: () =>
          new Promise((resClose, rejClose) => {
            for (const client of clients) {
              try {
                client.end();
              } catch {
                /* ignore */
              }
            }
            server.close((err) => (err ? rejClose(err) : resClose()));
          }),
      });
    });
    server.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE") {
        reject(new Error(`Orchestrator UI port ${port} is already in use.`));
        return;
      }
      reject(err);
    });
  });
}
