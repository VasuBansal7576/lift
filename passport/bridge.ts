/** Packaged MAIN-world adapter. No persistent SDK identity, cookies or trait storage APIs. */
let endpoint: URL | undefined, environmentKey: string | undefined;
try {
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="lift-passport-proxy"]',
  );
  const config = document.getElementById("lift-l3-config");
  if (meta?.content) {
    const url = new URL(meta.content, location.href);
    if (url.origin === location.origin && /^https?:$/.test(url.protocol))
      endpoint = url;
  } else if (config?.textContent) {
    const c = JSON.parse(config.textContent);
    const url = new URL(
      "identities/",
      String(c.flagsmithApiUrl).replace(/\/?$/, "/"),
    );
    if (
      (url.protocol === "https:" ||
        (url.protocol === "http:" &&
          ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))) &&
      !url.username &&
      !url.password &&
      typeof c.flagsmithEnvironmentKey === "string" &&
      !c.flagsmithEnvironmentKey.startsWith("ser.")
    ) {
      endpoint = url;
      environmentKey = c.flagsmithEnvironmentKey;
    }
  }
} catch {
  /* unsupported contract */
}
if (endpoint) {
  const url = endpoint;
  const identifier = "lift-passport-" + crypto.randomUUID(); // memory only, fresh each document
  window.addEventListener("message", async (event) => {
    if (
      event.source !== window ||
      event.origin !== location.origin ||
      event.data?.type !== "lift-passport-traits"
    )
      return;
    const traits = event.data.traits;
    if (
      !Array.isArray(traits) ||
      (traits.length < 7 || traits.length > 8) ||
      new Set(traits.map((t) => t.trait_key)).size !== traits.length ||
      traits.filter(t => t.trait_key !== "lift_lang").length !== 7 ||
      !traits.every(
        (t) =>
          (t.trait_key === "lift_lang" ? typeof t.trait_value === "string" && /^[a-z]{2,3}$/.test(t.trait_value) : /^lift_passport_(reducedMotion|largerText|largerTargets|contrast|plainLanguage|readingSupport|focusBoost)$/.test(
            t.trait_key,
          ) &&
          (typeof t.trait_value === "boolean" ||
            ["original", "soft", "high"].includes(t.trait_value))),
      )
    )
      return;
    try {
      const response = await fetch(url, {
        method: "POST",
        credentials: "omit",
        headers: {
          "Content-Type": "application/json",
          ...(environmentKey ? { "X-Environment-Key": environmentKey } : {}),
        },
        body: JSON.stringify({
          identifier,
          transient: true,
          traits: traits.map((t) => ({ ...t, transient: true })),
        }),
        signal: AbortSignal.timeout(3000),
      });
      window.dispatchEvent(
        new CustomEvent("lift:passport-session", {
          detail: { evaluated: response.ok, transient: true },
        }),
      );
    } catch {
      /* no retry, no persistence; original site still usable */
    }
  });
}
