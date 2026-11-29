import { validateUrl } from "../fixer/policy.ts";
import type { PanelConfig } from "./types.ts";
/** Provider policy only; never influences task completion or accessibility scores. */
export async function remotePageAllowed(
  raw: string,
  c: PanelConfig,
): Promise<boolean> {
  if (!c.allowRemoteVision) return false;
  try {
    const url = new URL(raw);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return false;
    const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
    if (loopback)
      return (c.remoteDemoUrls ?? []).some((rawBase) => {
        const base = new URL(rawBase);
        const path = base.pathname.endsWith("/")
          ? base.pathname
          : base.pathname + "/";
        return (
          url.origin === base.origin &&
          (url.pathname === base.pathname || url.pathname.startsWith(path))
        );
      });
    await validateUrl(url.href, false);
    return true;
  } catch {
    return false;
  }
}
