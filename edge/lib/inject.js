import {NEEDS} from '../../runtime/l3-needs.js';
import {
  BOOTSTRAP_PATH,
  CONFIG_SCRIPT_ID,
  FLAGSMITH_SDK_URL_DEFAULT,
  RUNTIME_PATH_PREFIX,
  isNullBodyStatus,
} from "./constants.js";
import { adjustCsp, rewriteMetaCspHtml } from "./csp.js";

export function escapeJsonForScript(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

function escapeAttr(value) {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function nonceAttr(nonce) {
  if (!nonce) return "";
  return ` nonce="${escapeAttr(nonce)}"`;
}

/** External observer is first in head; config/module scripts remain at head end. */
export function buildHeadSnippet(cfg) {
  const sdkUrl = cfg.sdkUrl || FLAGSMITH_SDK_URL_DEFAULT;
  const payload = {
    reach: cfg.reach || null,
    identity: cfg.identity,
    flagName: cfg.flagName,
    apiUrl: cfg.apiUrl,
    environmentKey: cfg.environmentKey,
    specId: cfg.specId || null,
    spec: cfg.spec || null,
    sdkUrl,
    evaluated: cfg.evaluated !== false,
    styleNonce: cfg.styleNonce || null,
  };
  const n = nonceAttr(cfg.scriptNonce);
  const tags = [
    `<script src="${RUNTIME_PATH_PREFIX}activation-observer.js"${n}></script>`,
    `<script type="application/json" id="${CONFIG_SCRIPT_ID}"${n}>${escapeJsonForScript(payload)}</script>`,
  ];
  if (cfg.evaluated === false) {
    tags.push(`<script type="module" src="${escapeAttr(sdkUrl)}"${n}></script>`);
  }
  tags.push(
    `<script type="module" src="${RUNTIME_PATH_PREFIX}runtime.js"${n}></script>`,
    `<script type="module" src="${BOOTSTRAP_PATH}"${n}></script>`,
  );
  if (cfg.reach) tags.push(`<script type="module" src="${RUNTIME_PATH_PREFIX}reach-runtime.js"${n}></script>`);
  if (cfg.l3) {
    tags.push(`<script type="application/json" id="lift-l3-config"${n}>${escapeJsonForScript(cfg.l3)}</script>`, `<link rel="stylesheet" href="${RUNTIME_PATH_PREFIX}l3.css">`, `<script type="module" src="${RUNTIME_PATH_PREFIX}l3-v2.js"${n}></script>`);
  }
  return tags.join("");
}

function splitObserver(snippet) {
  const prefix = `<script src="${RUNTIME_PATH_PREFIX}activation-observer.js"`;
  if (!snippet.startsWith(prefix)) return { early: "", rest: snippet };
  const end = snippet.indexOf("</script>") + "</script>".length;
  return { early: snippet.slice(0, end), rest: snippet.slice(end) };
}

export function injectHead(html, snippet) {
  if (typeof html !== "string") return html;
  const lower = html.toLowerCase();
  const { early, rest } = splitObserver(snippet);
  const headOpen = /<head\b[^>]*>/i.exec(html);
  const headClose = lower.lastIndexOf("</head>");
  if (headClose !== -1) {
    if (headOpen) {
      const at = headOpen.index + headOpen[0].length;
      return html.slice(0, at) + early + html.slice(at, headClose) + rest + html.slice(headClose);
    }
    return html.slice(0, headClose) + snippet + html.slice(headClose);
  }
  const htmlOpen = lower.indexOf("<html");
  if (htmlOpen !== -1) {
    const gt = html.indexOf(">", htmlOpen);
    if (gt !== -1) {
      return `${html.slice(0, gt + 1)}<head>${snippet}</head>${html.slice(gt + 1)}`;
    }
  }
  const bodyOpen = lower.search(/<body\b/);
  if (bodyOpen !== -1) {
    const gt = html.indexOf(">", bodyOpen);
    if (gt !== -1) return html.slice(0, bodyOpen) + `<head>${snippet}</head>` + html.slice(bodyOpen);
  }
  return `<head>${snippet}</head>` + html;
}

export function stripValidators(headers) {
  for (const key of ["ETag", "etag", "Last-Modified", "last-modified"]) {
    headers.delete(key);
  }
  headers.delete("content-length");
  headers.delete("Content-Length");
}

function applyExtraHeaders(headers, extra) {
  if (!extra) return;
  for (const [key, value] of Object.entries(extra)) {
    if (value == null) continue;
    if (key.toLowerCase() === "set-cookie") headers.append("Set-Cookie", value);
    else headers.set(key, value);
  }
  stripValidators(headers);
}

/**
 * HTMLRewriter in the Worker runtime; string inject in Node unit tests.
 * Returns null on rewriter/parse failure so the caller can fail open from
 * buffered origin bytes (Miniflare HTMLRewriter can drop the original
 * stream after transform() starts).
 */
export async function injectHtmlResponse(response, snippet, extraHeaders, injectOpts) {
  const cspOpts = injectOpts?.cspOpts || null;
  try {
    if (isNullBodyStatus(response.status) || response.body == null) {
      const headers = new Headers(response.headers);
      applyExtraHeaders(headers, extraHeaders);
      return new Response(null, { status: response.status, statusText: response.statusText, headers });
    }
    if (typeof HTMLRewriter === "function") {
      let injected = false;
      const { early, rest } = splitObserver(snippet);
      const rewritten = new HTMLRewriter()
        .on("html", {element(el) {
          if (injectOpts?.l3Rules) {
            for (const need of NEEDS) if(injectOpts.l3Rules[need]) el.setAttribute(`data-lift-l3-${need}`, "");
            el.setAttribute("data-lift-l3-edge", "");
          }
        }})
        .on("head", {
          element(el) {
            if (early) el.prepend(early, { html: true });
            el.append(rest, { html: true });
            injected = true;
          },
        })
        .on("meta", {
          element(el) {
            const equiv = (el.getAttribute("http-equiv") || "").toLowerCase();
            if (equiv !== "content-security-policy") return;
            const content = el.getAttribute("content");
            if (!content || !cspOpts) return;
            el.setAttribute("content", adjustCsp(content, cspOpts));
          },
        })
        .transform(response);
      // Drain inside the try so a mid-stream HTMLRewriter error cannot
      // escape and truncate the response. Caller fail-opens on null.
      const buffer = await rewritten.arrayBuffer();
      const out = injected ? buffer : injectHead(new TextDecoder().decode(buffer), snippet);
      const headers = new Headers(rewritten.headers);
      applyExtraHeaders(headers, extraHeaders);
      return new Response(out, { status: rewritten.status, statusText: rewritten.statusText, headers });
    }
    const html = await response.text();
    let out = injectHead(html, snippet);
    if (cspOpts) {
      out = rewriteMetaCspHtml(out, (policy) => adjustCsp(policy, cspOpts));
    }
    const headers = new Headers(response.headers);
    applyExtraHeaders(headers, extraHeaders);
    return new Response(out, { status: response.status, statusText: response.statusText, headers });
  } catch {
    return null;
  }
}
