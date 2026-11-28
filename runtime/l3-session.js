import { NEEDS } from "./l3-needs.js";
const COOKIE = "lift_l3_session";
const safeId = (id) => /^lift-l3-[a-f0-9-]{36}$/i.test(id || "");
export function readSessionCookie(cookie, now = Date.now(), ttl = 120000) {
  try {
    const encoded = cookie
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(COOKIE + "="))
      ?.slice(COOKIE.length + 1);
    const v = JSON.parse(decodeURIComponent(encoded || ""));
    if (
      !safeId(v.id) ||
      !Number.isFinite(v.at) ||
      now - v.at > ttl ||
      v.at > now + 1000 ||
      !/^[01]{6}$/.test(v.bits)
    )
      return null;
    return {
      id: v.id,
      states: Object.fromEntries(NEEDS.map((n, i) => [n, v.bits[i] === "1"])),
    };
  } catch {
    return null;
  }
}
