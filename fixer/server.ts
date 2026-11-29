import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { FixerConfig, SiteResult } from "./types.ts";
import { OwnerFlag } from "./flags.ts";
import { renderReport } from "./report.ts";
import { recheck } from "./recheck.ts";
import { digest } from "./writer.ts";
import { FlagsmithHttpError } from "../orchestrator/src/flagsmith/http.ts";
import { stripSecretsFromText } from "../orchestrator/src/secrets.ts";
export interface Approval {
  specDigest: string;
  url: string;
  approvedAt: string;
  rollout: number;
  flag: string;
  revoked?: boolean;
}
export async function serveReport(
  result: SiteResult,
  c: FixerConfig,
  resultFile: string,
  port = 4140,
  pct = 10,
  watchMs = 60000,
) {
  if (!((port >= 4140 && port <= 4159) || (port >= 4200 && port <= 4219) || (port >= 4320 && port <= 4339)))
    throw new Error("Report port must be 4140..4159, S5 4200..4219, or S11 4320..4339");
  if (pct <= 0 || pct > 100) throw new Error("Rollout must be 1..100");
  if (watchMs < 10000) throw new Error("Watch interval minimum 10s");
  const flag = new OwnerFlag(result.finalUrl, result.spec.id);
  const initial = await flag.ensure();
  const base = dirname(resultFile),
    token = randomBytes(24).toString("hex");
  let busy = false,
    rollout = initial.rollout;
  let statusMessage = `Flagsmith rollout ${rollout}% · local watchdog running`;
  const receiptFile = join(base, "approval.json");
  const receipt = (revoked = false) =>
    writeFileSync(
      receiptFile,
      JSON.stringify(
        {
          specDigest: digest(result.spec),
          url: result.finalUrl,
          approvedAt: new Date().toISOString(),
          rollout,
          flag: flag.name,
          revoked,
        } satisfies Approval,
        null,
        2,
      ),
      { mode: 0o600 },
    );
  const server = createServer(async (req, res) => {
    const reply = (status: number, data: unknown) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(JSON.stringify(data));
    };
    // Host and exact Origin validation prevent DNS-rebinding and browser CSRF on loopback admin controls.
    const origin = `http://127.0.0.1:${port}`;
    if (req.headers.host !== `127.0.0.1:${port}`)
      return reply(403, { error: "Invalid Host" });
    const path = new URL(req.url || "/", origin).pathname;
    if (path === "/api/session" && req.method === "GET")
      return reply(200, { token, rollout, message: statusMessage });
    if (path.startsWith("/api/")) {
      if (req.method !== "POST" || req.headers.origin !== origin)
        return reply(403, { error: "Local same-origin POST required" });
      const sent = String(req.headers["x-lift-token"] || "");
      if (
        sent.length !== token.length ||
        !timingSafeEqual(Buffer.from(sent), Buffer.from(token))
      )
        return reply(403, { error: "Invalid session token" });
      if (busy)
        return reply(409, { error: "A gate or rollout is already running" });
      busy = true;
      try {
        if (path === "/api/approve") {
          if (!result.gate.passed)
            throw new Error("Initial safety gate failed; rescan required");
          const live = await recheck(result, c);
          if (!live.passed) throw new Error(live.reason);
          rollout = (await flag.rollout(pct)).rollout;
          receipt();
          statusMessage = `Approved · Flagsmith allocation ${rollout}% · public assignment may take seconds to propagate · ${live.reason}`;
          return reply(200, {
            message: statusMessage,
            rollout,
          });
        }
        if (path === "/api/undo") {
          rollout = (await flag.rollout(0)).rollout;
          receipt(true);
          statusMessage = "Undone · Flagsmith control at 100%; original page";
          return reply(200, {
            message: statusMessage,
            rollout,
          });
        }
        return reply(404, { error: "Unknown action" });
      } catch (error) {
        const reason =
          error instanceof FlagsmithHttpError
            ? "Flagsmith HTTP " + error.status
            : stripSecretsFromText(
                error instanceof Error
                  ? error.message
                  : "Gate or service error",
              );
        statusMessage = reason + ". No success claimed.";
        console.error("S2 owner action failed: " + reason);
        return reply(422, { error: reason + ". No success claimed." });
      } finally {
        busy = false;
      }
    }
    if (req.method !== "GET" && req.method !== "HEAD")
      return reply(405, { error: "Method not allowed" });
    try {
      if (path === "/" || path === "/report.html") {
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        });
        return res.end(renderReport(result));
      }
      const file = path.slice(1);
      const allowed = new Set([
        "before.png",
        "after.png",
        "visual-diff.png",
        ...(result.hear?.before ? [result.hear.before.audio, result.hear.before.transcript] : []),
        ...(result.hear?.after ? [result.hear.after.audio, result.hear.after.transcript] : []),
        result.artifacts.recording,
        ...(result.visionSamples || []).map((s) => s.image),
        ...[...(result.personaPanel?.before.results ?? []), ...(result.personaPanel?.after?.results ?? [])].flatMap(r => [r.videoPath, r.screenshotPath, r.rates?.representativeSuccess?.videoPath, r.rates?.representativeSuccess?.screenshotPath, r.rates?.representativeFailure?.videoPath, r.rates?.representativeFailure?.screenshotPath]).filter((p): p is string => !!p && /^panel-(before|after)-(blind|keyboard|tremor|low-vision|cognitive)(?:-(success|failure))?\.(webm|png)$/.test(p)),
      ]);
      if (!allowed.has(file) || file.includes("/"))
        return reply(404, { error: "Not found" });
      const data = readFileSync(join(base, file));
      res.writeHead(200, {
        "Content-Type": file.endsWith(".wav") ? "audio/wav" : file.endsWith(".txt") ? "text/plain; charset=utf-8" : file.endsWith(".webm")
          ? "video/webm"
          : file.endsWith(".jpg")
            ? "image/jpeg"
            : "image/png",
        "Cache-Control": "no-store",
      });
      return res.end(data);
    } catch {
      return reply(404, { error: "Not found" });
    }
  });
  const watchdog = setInterval(async () => {
    if (busy || rollout === 0) return;
    busy = true;
    try {
      const live = await recheck(result, c);
      if (!live.passed) {
        rollout = (await flag.rollout(0)).rollout;
        receipt(true);
        statusMessage =
          "Automatically rolled back · live safety gate failed · original page";
        console.error(
          "S2 auto-rollback: live safety gate failed; control restored",
        );
      }
    } catch {
      try {
        rollout = (await flag.rollout(0)).rollout;
        receipt(true);
        statusMessage =
          "Automatically rolled back · live safety gate failed · original page";
        console.error("S2 auto-rollback: monitor error; control restored");
      } catch {
        statusMessage =
          "Rollback unavailable · Flagsmith cannot be reached; check manually";
        console.error(
          "S2 rollback unavailable: Flagsmith could not be reached; manual check required",
        );
      }
    } finally {
      busy = false;
    }
  }, watchMs);
  watchdog.unref();
  await new Promise<void>((ok, error) => {
    server.once("error", error);
    server.listen(port, "127.0.0.1", ok);
  });
  return {
    server,
    flag,
    close: () => {
      clearInterval(watchdog);
      server.close();
    },
    url: `http://127.0.0.1:${port}/`,
  };
}
