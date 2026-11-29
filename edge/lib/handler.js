import { rewriteNative } from "./native.js";
import { validateReach } from "../../runtime/reach-schema.js";
import { readSessionCookie } from "../../runtime/l3-session.js";
import { bootstrapResponse } from "./bootstrap-source.js";
import {
  COOKIE_CACHE_CONTROL,
  DEFAULT_EVAL_TIMEOUT_MS,
  DEFAULT_FLAG_NAME,
  FLAGSMITH_SDK_URL_DEFAULT,
  MAX_HTML_BYTES,
  PERSONAL_CACHE_CONTROL,
  RUNTIME_PATH_PREFIX,
  SPEC_PATH_PREFIX,
  WALL_TIMING_NAME,
  isNullBodyStatus,
  isSpecKey,
  originOf,
  trailingSlash,
} from "./constants.js";
import { visitorFromRequest } from "./cookie.js";
import { adjustCsp, findMetaCsp, inspectCsp, sdkOriginFromUrl } from "./csp.js";
import { evaluateSpecId } from "./flagsmith.js";
import {
  buildHeadSnippet,
  injectHtmlResponse,
  stripValidators,
} from "./inject.js";
import { buildOriginRequest } from "./origin-url.js";

export { buildOriginRequest, resolveOriginDestination } from "./origin-url.js";

function wallMeter() {
  const start = performance.now();
  return {
    ms() {
      return performance.now() - start;
    },
  };
}

let warnedServerEnvKey = false;

function clientEnvironmentKey(raw) {
  const key = String(raw || "").trim();
  if (!key) return "";
  if (key.startsWith("ser.")) {
    if (!warnedServerEnvKey) {
      warnedServerEnvKey = true;
      console.warn(
        "FLAGSMITH_ENVIRONMENT_KEY looks like a server-side key; treating as unset",
      );
    }
    return "";
  }
  return key;
}

export function readEnv(env) {
  const timeout = Number(env?.FLAGSMITH_EVAL_TIMEOUT_MS);
  return {
    origin: String(env?.ORIGIN || "").replace(/\/+$/, ""),
    apiUrl: trailingSlash(String(env?.FLAGSMITH_API_URL || "")),
    environmentKey: clientEnvironmentKey(env?.FLAGSMITH_ENVIRONMENT_KEY),
    flagName: String(env?.FLAGSMITH_FLAG_NAME || DEFAULT_FLAG_NAME),
    sdkUrl: String(env?.FLAGSMITH_SDK_URL || FLAGSMITH_SDK_URL_DEFAULT),
    timeoutMs:
      Number.isFinite(timeout) && timeout > 0
        ? timeout
        : DEFAULT_EVAL_TIMEOUT_MS,
    nativeRewrite: env?.LIFT_NATIVE_REWRITE === "true",
    l3Enabled: env?.LIFT_L3_ENABLED === "true",
    l3ApiUrl: trailingSlash(
      String(env?.LIFT_L3_API_URL || env?.FLAGSMITH_API_URL || ""),
    ),
    l3EnvironmentKey: clientEnvironmentKey(
      env?.LIFT_L3_ENVIRONMENT_KEY || env?.FLAGSMITH_ENVIRONMENT_KEY,
    ),
    specs: env?.SPECS || null,
    assets: env?.ASSETS || null,
  };
}

export function isHtmlResponse(response) {
  if (!response) return false;
  const type =
    response.headers.get("content-type") ||
    response.headers.get("Content-Type") ||
    "";
  return /text\/html/i.test(type);
}

function isDocumentLike(request) {
  const dest = (request.headers.get("Sec-Fetch-Dest") || "").toLowerCase();
  if (dest === "document" || dest === "iframe" || dest === "frame") return true;
  if (dest) return false;
  const accept = request.headers.get("Accept") || "";
  return /text\/html/i.test(accept);
}

/** Document navigations only. CSS/JS/image/empty fetches skip eval and identity. */
export function isDocumentRequest(request) {
  if (request.method !== "GET") return false;
  return isDocumentLike(request);
}

export function rewriteLocation(headers, originBase, workerOrigin) {
  const loc = headers.get("Location") || headers.get("location");
  if (!loc) return;
  try {
    const dest = new URL(loc, originBase);
    const origin = new URL(originBase);
    if (dest.host === origin.host) {
      const worker = new URL(workerOrigin);
      dest.protocol = worker.protocol;
      dest.host = worker.host;
      headers.set("Location", dest.toString());
    }
  } catch {
    /* leave origin Location */
  }
}

function withServerTiming(headers, wallMs, failOpen) {
  const parts = [`${WALL_TIMING_NAME};dur=${Number(wallMs).toFixed(2)}`];
  if (failOpen) parts.push(`liftfail;desc="${failOpen}"`);
  headers.set("Server-Timing", parts.join(", "));
}

function appendVary(headers, tokens) {
  const current = headers.get("Vary") || "";
  const parts = current
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.some((p) => p === "*")) return;
  const seen = new Set(parts.map((p) => p.toLowerCase()));
  for (const token of tokens) {
    if (!seen.has(token.toLowerCase())) {
      parts.push(token);
      seen.add(token.toLowerCase());
    }
  }
  if (parts.length) headers.set("Vary", parts.join(", "));
}

function applyHtmlVary(headers) {
  appendVary(headers, ["Sec-Fetch-Dest", "Accept"]);
}

function applyInjectedHtmlHeaders(headers, opts) {
  headers.set("Cache-Control", PERSONAL_CACHE_CONTROL);
  headers.delete("Age");
  headers.delete("Expires");
  headers.delete("s-maxage");
  headers.delete("Surrogate-Control");
  stripValidators(headers);
  const cspKeys = ["Content-Security-Policy", "content-security-policy"];
  for (const key of cspKeys) {
    if (!headers.has(key)) continue;
    headers.set(
      key,
      adjustCsp(headers.get(key), {
        sdkOrigin: sdkOriginFromUrl(opts.sdkUrl),
        flagsmithOrigin: originOf(opts.apiUrl),
        additionalConnectOrigins: opts.l3ApiUrl
          ? [originOf(opts.l3ApiUrl)]
          : [],
        scriptNonce: opts.scriptNonce || null,
      }),
    );
  }
  if (opts.setCookie) headers.append("Set-Cookie", opts.setCookie);
  withServerTiming(headers, opts.cpuMs, opts.failOpen);
}

function finalizePassthrough(response, opts) {
  const headers = new Headers(response.headers);
  rewriteLocation(headers, opts.originBase, opts.workerOrigin);
  if (opts.varyHtml) applyHtmlVary(headers);
  if (opts.injected) {
    applyInjectedHtmlHeaders(headers, opts);
  } else {
    if (
      opts.failOpen &&
      opts.personalize &&
      !isNullBodyStatus(response.status)
    ) {
      stripValidators(headers);
    }
    if (opts.setCookie) {
      headers.append("Set-Cookie", opts.setCookie);
      headers.set("Cache-Control", COOKIE_CACHE_CONTROL);
    }
    if (opts.cpuMs != null)
      withServerTiming(headers, opts.cpuMs, opts.failOpen);
  }
  const body =
    isNullBodyStatus(response.status) || response.body == null
      ? null
      : response.body;
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function statusFor(error) {
  return error === 400 ? 400 : 404;
}

async function serveRuntime(request, url, cfg, wall) {
  const relative = url.pathname.slice(RUNTIME_PATH_PREFIX.length - 1) || "/";
  if (relative.includes("..") || relative.includes("\\")) {
    return new Response("not found", { status: 404 });
  }
  if (cfg.assets && typeof cfg.assets.fetch === "function") {
    try {
      const assetUrl = new URL(relative, url.origin);
      const res = await cfg.assets.fetch(
        new Request(assetUrl, { method: "GET" }),
      );
      if (res && res.ok) {
        const headers = new Headers(res.headers);
        if (relative.endsWith(".js") || url.pathname.endsWith(".js")) {
          headers.set("Content-Type", "text/javascript; charset=utf-8");
        }
        if (relative.endsWith(".json")) {
          headers.set("Content-Type", "application/json; charset=utf-8");
        }
        headers.set("Cache-Control", "public, max-age=60");
        withServerTiming(headers, wall.ms(), null);
        return new Response(res.body, { status: res.status, headers });
      }
    } catch {
      /* fall through to origin */
    }
  }
  if (!cfg.origin) return new Response("not found", { status: 404 });
  try {
    const built = buildOriginRequest(request, cfg.origin);
    if ("error" in built) {
      return new Response("not found", { status: statusFor(built.error) });
    }
    const proxied = await fetch(built.request);
    const headers = new Headers(proxied.headers);
    if (url.pathname.endsWith(".js"))
      headers.set("Content-Type", "text/javascript; charset=utf-8");
    withServerTiming(headers, wall.ms(), null);
    return new Response(proxied.body, { status: proxied.status, headers });
  } catch {
    return new Response("not found", { status: 404 });
  }
}

async function serveSpec(url, cfg, wall) {
  let id;
  try {
    id = decodeURIComponent(url.pathname.slice(SPEC_PATH_PREFIX.length));
  } catch {
    const headers = new Headers({ "Cache-Control": "no-store" });
    withServerTiming(headers, wall.ms(), "malformed-path");
    return new Response("not found", { status: 404, headers });
  }
  if (!isSpecKey(id) || !cfg.specs || typeof cfg.specs.get !== "function") {
    const headers = new Headers({ "Cache-Control": "no-store" });
    withServerTiming(headers, wall.ms(), "kv-miss");
    return new Response("not found", { status: 404, headers });
  }
  let raw;
  try {
    raw = await cfg.specs.get(id);
  } catch {
    raw = null;
  }
  if (raw == null || raw === "") {
    const headers = new Headers({ "Cache-Control": "no-store" });
    withServerTiming(headers, wall.ms(), "kv-miss");
    return new Response("not found", { status: 404, headers });
  }
  const body = typeof raw === "string" ? raw : JSON.stringify(raw);
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store",
  });
  withServerTiming(headers, wall.ms(), null);
  return new Response(body, { status: 200, headers });
}

async function loadSpecJson(specs, specId) {
  if (
    !specId ||
    !isSpecKey(specId) ||
    !specs ||
    typeof specs.get !== "function"
  ) {
    return { miss: true };
  }
  let raw;
  try {
    raw = await specs.get(specId);
  } catch {
    return { miss: true };
  }
  if (raw == null || raw === "") return { miss: true };
  if (typeof raw === "object") return { spec: raw };
  try {
    return { spec: JSON.parse(raw) };
  } catch {
    return { parseError: true };
  }
}

function declaredContentLength(originRes) {
  const raw =
    originRes.headers.get("content-length") ||
    originRes.headers.get("Content-Length");
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function concatChunks(chunks) {
  let total = 0;
  for (const chunk of chunks) total += chunk.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function remainderStream(prefix, overflow, reader) {
  let i = 0;
  let overflowSent = false;
  return new ReadableStream({
    async pull(controller) {
      if (i < prefix.length) {
        controller.enqueue(prefix[i++]);
        return;
      }
      if (!overflowSent) {
        overflowSent = true;
        controller.enqueue(overflow);
        return;
      }
      const next = await reader.read();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

async function bufferHtml(originRes) {
  const declared = declaredContentLength(originRes);
  if (declared != null && declared > MAX_HTML_BYTES) {
    return { tooLarge: true, unbuffered: true };
  }
  // workerd fetch() already decodes gzip/br while leaving Content-Encoding set.
  // A second decode of that body 404s. Node unit tests mock decoded bytes plus
  // the leftover Content-Encoding header. Real gzip is covered in wrangler e2e.
  const stream = originRes.body;
  if (!stream) return { bytes: new Uint8Array(0), html: "" };
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk =
      value instanceof Uint8Array ? value.slice() : new Uint8Array(value);
    total += chunk.byteLength;
    if (total > MAX_HTML_BYTES) {
      return { tooLarge: true, stream: remainderStream(chunks, chunk, reader) };
    }
    chunks.push(chunk);
  }
  const bytes = concatChunks(chunks);
  return { bytes, html: new TextDecoder("utf-8").decode(bytes) };
}

function replayResponse(originRes, body) {
  const headers = new Headers(originRes.headers);
  headers.delete("Content-Length");
  headers.delete("content-length");
  headers.delete("Content-Encoding");
  headers.delete("content-encoding");
  return new Response(body, {
    status: originRes.status,
    statusText: originRes.statusText,
    headers,
  });
}

function nativeDocumentResponse(
  originRes,
  bytes,
  cfg,
  url,
  visitor,
  wall,
  transformed,
) {
  const headers = new Headers(originRes.headers);
  for (const key of [
    "Content-Length",
    "Content-Encoding",
    "Age",
    "Expires",
    "s-maxage",
    "Surrogate-Control",
  ])
    headers.delete(key);
  stripValidators(headers);
  if (transformed) headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", PERSONAL_CACHE_CONTROL);
  headers.set("X-Lift-Native", transformed ? "declarative" : "control");
  if (visitor.setCookie) headers.append("Set-Cookie", visitor.setCookie);
  rewriteLocation(headers, cfg.origin, url.origin);
  withServerTiming(headers, wall.ms(), null);
  applyHtmlVary(headers);
  return new Response(bytes, {
    status: originRes.status,
    statusText: originRes.statusText,
    headers,
  });
}

/**
 * Cloudflare Worker reverse proxy. Fail-open: origin HTML is returned
 * unmodified on Flagsmith errors, KV miss, timeout, parse errors, or non-HTML.
 * Exceptions and malformed percent-encoding return 404 (never 502).
 */
export async function handleRequest(request, env) {
  const wall = wallMeter();
  const cfg = readEnv(env);
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return new Response("bad request", { status: 400 });
  }

  if (url.pathname === "/__lift/bootstrap.js") {
    const res = bootstrapResponse();
    const headers = new Headers(res.headers);
    withServerTiming(headers, wall.ms(), null);
    return new Response(res.body, { status: 200, headers });
  }
  if (url.pathname.startsWith(SPEC_PATH_PREFIX)) {
    return serveSpec(url, cfg, wall);
  }
  if (url.pathname.startsWith(RUNTIME_PATH_PREFIX)) {
    return serveRuntime(request, url, cfg, wall);
  }

  if (!cfg.origin) {
    return new Response("ORIGIN is not configured", { status: 500 });
  }

  const built = buildOriginRequest(request, cfg.origin);
  if ("error" in built) {
    return new Response(
      built.reason === "open-proxy" ? "bad request" : "not found",
      {
        status: statusFor(built.error),
      },
    );
  }

  const personalize = isDocumentRequest(request);
  const visitor = personalize
    ? visitorFromRequest(request, url)
    : { id: null, setCookie: null, minted: false };

  const l3Session =
    cfg.l3Enabled && personalize
      ? readSessionCookie(request.headers.get("Cookie") || "")
      : null;
  const l3Promise = l3Session
    ? evaluateSpecId({
        apiUrl: cfg.l3ApiUrl,
        environmentKey: cfg.l3EnvironmentKey,
        identifier: l3Session.id,
        states: l3Session.states,
        timeoutMs: cfg.timeoutMs,
      })
    : Promise.resolve(null);

  const evalPromise =
    personalize && visitor.id
      ? evaluateSpecId({
          apiUrl: cfg.apiUrl,
          environmentKey: cfg.environmentKey,
          identifier: visitor.id,
          flagName: cfg.flagName,
          timeoutMs: cfg.timeoutMs,
        })
      : Promise.resolve({ skipped: true, ok: false, reason: "skipped" });

  let originRes;
  let evaluated;
  let l3Evaluated;
  try {
    const originPromise = fetch(built.request).then(
      (res) => ({ ok: true, res }),
      (err) => ({ ok: false, err }),
    );
    const [evalResult, originSettled, l3Result] = await Promise.all([
      evalPromise,
      originPromise,
      l3Promise,
    ]);
    l3Evaluated = l3Result;
    evaluated = evalResult;
    if (!originSettled.ok) {
      return new Response("not found", { status: 404 });
    }
    originRes = originSettled.res;
  } catch {
    return new Response("not found", { status: 404 });
  }

  const html = isHtmlResponse(originRes);
  const baseOpts = {
    originBase: cfg.origin,
    workerOrigin: url.origin,
    sdkUrl: cfg.sdkUrl,
    apiUrl: cfg.apiUrl,
    setCookie: personalize ? visitor.setCookie : null,
    cpuMs: wall.ms(),
    html,
    personalize,
    varyHtml:
      (request.method === "GET" || request.method === "HEAD") &&
      (html || isDocumentLike(request)),
  };

  if (!html || !personalize) {
    const reason = !html
      ? "non-html"
      : request.method === "HEAD"
        ? "head"
        : request.method === "GET"
          ? "non-document"
          : "method";
    return finalizePassthrough(originRes, {
      ...baseOpts,
      failOpen: reason,
      cpuMs: wall.ms(),
    });
  }

  if (isNullBodyStatus(originRes.status) || originRes.body == null) {
    return finalizePassthrough(originRes, {
      ...baseOpts,
      failOpen: "empty-body",
      cpuMs: wall.ms(),
    });
  }

  const failOpenFrom = (bytes, originLike, reason) =>
    finalizePassthrough(replayResponse(originLike, bytes), {
      ...baseOpts,
      failOpen: reason,
      cpuMs: wall.ms(),
    });

  let buffered;
  try {
    buffered = await bufferHtml(originRes);
  } catch {
    return new Response("not found", { status: 404 });
  }
  if (buffered.tooLarge) {
    if (buffered.unbuffered) {
      return finalizePassthrough(originRes, {
        ...baseOpts,
        failOpen: "html-too-large",
        cpuMs: wall.ms(),
      });
    }
    return failOpenFrom(
      buffered.stream || buffered.bytes,
      originRes,
      "html-too-large",
    );
  }

  const headerCsp =
    originRes.headers.get("Content-Security-Policy") ||
    originRes.headers.get("content-security-policy") ||
    "";
  const metaCsp = findMetaCsp(buffered.html);
  const headerInfo = inspectCsp(headerCsp);
  if (!headerInfo.ok && !cfg.nativeRewrite) {
    return failOpenFrom(buffered.bytes, originRes, headerInfo.reason || "csp");
  }
  const metaInfo = inspectCsp(metaCsp ? metaCsp.content : "");
  if (!metaInfo.ok && !cfg.nativeRewrite) {
    return failOpenFrom(buffered.bytes, originRes, metaInfo.reason || "csp");
  }
  const cspInfo = {
    scriptNonce: headerInfo.scriptNonce || metaInfo.scriptNonce,
    styleNonce: headerInfo.styleNonce || metaInfo.styleNonce,
    strictDynamic: headerInfo.strictDynamic || metaInfo.strictDynamic,
  };

  try {
    if (!evaluated || evaluated.skipped) {
      return failOpenFrom(buffered.bytes, originRes, "flagsmith-down");
    }
    if (!evaluated.ok)
      return failOpenFrom(buffered.bytes, originRes, evaluated.reason);
    if (l3Evaluated && !l3Evaluated.ok)
      return failOpenFrom(buffered.bytes, originRes, l3Evaluated.reason);

    let spec = null;
    if (evaluated.specId) {
      const loaded = await loadSpecJson(cfg.specs, evaluated.specId);
      if (loaded.miss)
        return failOpenFrom(buffered.bytes, originRes, "kv-miss");
      if (loaded.parseError)
        return failOpenFrom(buffered.bytes, originRes, "parse-error");
      spec = loaded.spec;
    }

    if (cfg.nativeRewrite && !spec && !cfg.l3Enabled)
      return nativeDocumentResponse(
        originRes,
        buffered.bytes,
        cfg,
        url,
        visitor,
        wall,
        false,
      );
    let injectedBytes = buffered.bytes;
    if (cfg.nativeRewrite && spec) {
      const charset = originRes.headers
        .get("content-type")
        ?.match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1];
      if (charset && !/^(?:utf-?8|us-ascii)$/i.test(charset))
        return failOpenFrom(buffered.bytes, originRes, "native-encoding");
      new TextDecoder("utf-8", { fatal: true }).decode(buffered.bytes);
      let bundle;
      try {
        const raw = await cfg.specs.get("native:" + evaluated.specId);
        if (typeof raw !== "string" || raw.length > 262144)
          return failOpenFrom(
            buffered.bytes,
            originRes,
            "native-bundle-budget",
          );
        bundle = JSON.parse(raw);
      } catch {
        return failOpenFrom(buffered.bytes, originRes, "native-bundle-missing");
      }
      if (
        cfg.l3Enabled &&
        bundle.plan?.some(
          (binding) => spec.ops[binding.index]?.op === "injectCSS",
        )
      )
        return failOpenFrom(
          buffered.bytes,
          originRes,
          "native-css-l3-guard-required",
        );
      let native;
      try {
        native = await rewriteNative(
          buffered.html,
          bundle,
          spec,
          new URL(url.pathname + url.search, cfg.origin).href,
          { csp: headerCsp },
        );
      } catch (error) {
        const reason = /^native-[a-z-]+$/.test(error?.message || "")
          ? error.message
          : "native-error";
        return failOpenFrom(buffered.bytes, originRes, reason);
      }
      injectedBytes = new TextEncoder().encode(native.html);
      spec = native.spec;
      if (!spec.ops.length && !cfg.l3Enabled && !spec.reach) {
        return nativeDocumentResponse(
          originRes,
          injectedBytes,
          cfg,
          url,
          visitor,
          wall,
          true,
        );
      }
    }
    if (!headerInfo.ok || !metaInfo.ok)
      return failOpenFrom(buffered.bytes, originRes, "csp");

    const cspOpts = {
      sdkOrigin: sdkOriginFromUrl(cfg.sdkUrl),
      flagsmithOrigin: originOf(cfg.apiUrl),
      additionalConnectOrigins: cfg.l3Enabled ? [originOf(cfg.l3ApiUrl)] : [],
      scriptNonce: cspInfo.scriptNonce,
    };

    const l3 = cfg.l3Enabled
      ? {
          flagsmithApiUrl: cfg.l3ApiUrl,
          flagsmithEnvironmentKey: cfg.l3EnvironmentKey,
          rules: l3Evaluated?.l3Rules || {},
        }
      : null;
    const reach = spec?.reach;
    if (
      reach &&
      (reach.origin !== new URL(cfg.origin).origin ||
        !(await validateReach(reach)))
    )
      return failOpenFrom(buffered.bytes, originRes, "reach-gate");
    const snippet = buildHeadSnippet({
      reach: reach || null,
      l3,
      identity: visitor.id,
      flagName: cfg.flagName,
      apiUrl: cfg.apiUrl,
      environmentKey: cfg.environmentKey,
      specId: evaluated.specId,
      spec,
      sdkUrl: cfg.sdkUrl,
      evaluated: true,
      scriptNonce: cspInfo.scriptNonce,
      styleNonce: cspInfo.styleNonce,
    });

    const extra = {
      "Cache-Control": PERSONAL_CACHE_CONTROL,
    };
    if (visitor.setCookie) extra["Set-Cookie"] = visitor.setCookie;
    extra["Server-Timing"] = `${WALL_TIMING_NAME};dur=${wall.ms().toFixed(2)}`;
    if (headerCsp) {
      extra["Content-Security-Policy"] = adjustCsp(headerCsp, cspOpts);
    }

    const toInject = replayResponse(originRes, injectedBytes);
    const injected = await injectHtmlResponse(toInject, snippet, extra, {
      cspOpts,
      l3Rules: l3?.rules,
    });
    if (!injected)
      return failOpenFrom(buffered.bytes, originRes, "parse-error");
    rewriteLocation(injected.headers, cfg.origin, url.origin);
    stripValidators(injected.headers);
    withServerTiming(injected.headers, wall.ms(), null);
    if (baseOpts.varyHtml) applyHtmlVary(injected.headers);
    return injected;
  } catch {
    return failOpenFrom(buffered.bytes, originRes, "parse-error");
  }
}
