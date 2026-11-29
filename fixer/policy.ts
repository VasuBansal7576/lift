import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import robotsParser from "robots-parser";
import type { BrowserContext, Route } from "@playwright/test";
import type { FixerConfig } from "./types.ts";
export const AGENT = "LiftAccessibilityAudit";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
export function privateAddress(ip: string): boolean {
  if (ip.includes(":")) {
    const n = ip.toLowerCase();
    return !/^[23][0-9a-f]{0,3}:/.test(n) || n.startsWith("2001:db8:");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0)) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19))
  );
}
export async function validateUrl(
  raw: string,
  allowLocal = false,
): Promise<URL> {
  const u = new URL(raw);
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
    throw new Error("Only HTTP(S) URLs without credentials are allowed");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (allowLocal && ["127.0.0.1", "localhost", "::1"].includes(host)) return u;
  const addresses = isIP(host)
    ? [{ address: host }]
    : await lookup(host, { all: true });
  if (!addresses.length || addresses.some((a) => privateAddress(a.address)))
    throw new Error(
      "Private network URLs require an explicit local demo; remote private addresses are refused",
    );
  return u;
}
export class CrawlPolicy {
  private robots = new Map<string, Promise<ReturnType<typeof robotsParser>>>();
  private last = new Map<string, number>();
  readonly blocked: string[] = [];
  constructor(private c: FixerConfig) {}
  private async rules(u: URL) {
    if (!this.robots.has(u.origin))
      this.robots.set(
        u.origin,
        (async () => {
          const url = new URL("/robots.txt", u);
          let current = url;
          for (let i = 0; i < 4; i++) {
            await validateUrl(current.href, this.c.allowLocal);
            const res = await fetch(current, {
              redirect: "manual",
              signal: AbortSignal.timeout(this.c.navigationTimeoutMs),
              headers: { "User-Agent": AGENT },
            });
            if (
              res.status >= 300 &&
              res.status < 400 &&
              res.headers.get("location")
            ) {
              current = new URL(res.headers.get("location")!, current);
              continue;
            }
            // RFC 9309 §2.3.1.3: unavailable (4xx) permits crawling.
            // 429 is conservatively deferred as temporary overload.
            if (res.status >= 400 && res.status < 500 && res.status !== 429)
              return robotsParser(url.href, "");
            if (!res.ok)
              throw new Error(
                `robots.txt unavailable (${res.status}); scan deferred`,
              );
            const body = await res.text();
            if (body.length > 512000)
              throw new Error("robots.txt exceeds audit budget");
            return robotsParser(url.href, body);
          }
          throw new Error("robots.txt redirect limit");
        })(),
      );
    return this.robots.get(u.origin)!;
  }
  async allow(raw: string, throttle = true) {
    const u = await validateUrl(raw, this.c.allowLocal),
      robots = await this.rules(u);
    if (robots.isAllowed(u.href, AGENT) === false)
      throw new Error(`robots.txt disallows ${u.origin}${u.pathname}`);
    if (throttle) {
      const delay = Math.max(
        this.c.requestIntervalMs,
        (robots.getCrawlDelay(AGENT) || 0) * 1000,
      );
      if (delay > 60000)
        throw new Error("robots crawl-delay exceeds one-minute audit budget");
      await pause(
        Math.max(0, delay - (Date.now() - (this.last.get(u.origin) || 0))),
      );
      this.last.set(u.origin, Date.now());
    }
  }
  async install(context: BrowserContext) {
    const handler = async (route: Route) => {
      const req = route.request();
      if (!["GET", "HEAD"].includes(req.method())) {
        this.blocked.push(`${req.method()} blocked`);
        return route.abort();
      }
      try {
        if (req.isNavigationRequest()) await this.allow(req.url());
        else if (/^https?:/.test(req.url()))
          await validateUrl(req.url(), this.c.allowLocal);
        await route.fallback();
      } catch {
        await route.abort();
      }
    };
    await context.route("**/*", handler);
    return () => context.unroute("**/*", handler);
  }
}
