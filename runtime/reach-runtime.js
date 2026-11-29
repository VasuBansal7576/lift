import { validateReach } from "./reach-schema.js";
const protectedHost =
  "a,button,input,select,textarea,form,[contenteditable],[role=alert],[aria-live],[data-lift-essential]";
export async function mountReach(reach, doc = document) {
  if (
    !(await validateReach(reach)) ||
    doc.location.pathname !== reach.pathname ||
    doc.location.search !== reach.search ||
    doc.querySelector("[data-lift-reach]")
  )
    return null;
  const targets = reach.blocks.map((b) => {
    let el;
    try {
      const all = doc.querySelectorAll(b.selector);
      if (all.length === 1) el = all[0];
    } catch {}
    if (
      !el ||
      !el.matches("p,li") ||
      el.children.length ||
      el.closest(protectedHost) ||
      el.textContent !== b.original
    )
      return null;
    return { el, b, lang: el.getAttribute("lang"), applied: null };
  });
  if (targets.some((x) => !x)) return null; // exact source matching, atomic fail-open on drift
  const make = (tag, text) => {
    const e = doc.createElement(tag);
    if (text) e.textContent = text;
    return e;
  };
  const panel = make("section");
  panel.lang = "en";
  panel.setAttribute("data-lift-reach", "");
  panel.setAttribute("aria-label", "Reading and captions");
  panel.style.cssText =
    "background:#fff;color:#172638;border:2px solid #244c62;padding:16px;margin:16px;font:16px/1.6 system-ui";
  const status = make(
    "p",
    "AI-simplified / AI-translated — may contain errors. Original text is always one click away.",
  );
  status.setAttribute("role", "status");
  const label = make("label", "Reading mode "),
    select = make("select");
  select.setAttribute("aria-label", "Reading mode");
  for (const [key, text] of [
    ["original", "Original"],
    ["easy", "Easy read"],
    ["hi", "हिन्दी (Hindi)"],
  ]) {
    if (
      key !== "original" &&
      (!reach.blocks.length || !reach.blocks.every((b) => b.variants[key]))
    )
      continue;
    const option = make("option", text);
    option.value = key;
    select.append(option);
  }
  const reset = () => {
    for (const t of targets) {
      if (t.applied !== null && t.el.textContent === t.applied) {
        t.el.textContent = t.b.original;
        if (t.lang === null) t.el.removeAttribute("lang");
        else t.el.setAttribute("lang", t.lang);
      }
      t.applied = null;
    }
    select.value = "original";
  };
  select.onchange = () => {
    const mode = select.value;
    reset();
    select.value = mode;
    if (mode === "original") return;
    if (
      targets.some(
        (t) => !t.el.isConnected || t.el.textContent !== t.b.original,
      )
    ) {
      select.value = "original";
      status.textContent = "Page changed. Original retained; please rescan.";
      return;
    }
    for (const t of targets) {
      t.applied = t.b.variants[mode];
      t.el.textContent = t.applied;
      t.el.lang = t.b.languages?.[mode] || (mode === "hi" ? "hi" : "en");
    }
  };
  label.append(select);
  panel.append(label);
  const undo = make("button", "Original text");
  undo.type = "button";
  undo.onclick = reset;
  panel.append(undo, status);
  const tracks = [],
    urls = [];
  for (const c of reach.captions)
    for (const video of doc.querySelectorAll("video")) {
      const sources = [
        video.currentSrc,
        video.src,
        ...[...video.querySelectorAll("source")].map((s) => s.src),
      ];
      const originalSource = new URL(c.source);
      const expected =
        originalSource.origin === reach.origin
          ? new URL(
              originalSource.pathname + originalSource.search,
              doc.location.origin,
            ).href
          : c.source;
      if (
        !sources.includes(expected) ||
        video.querySelector("track[kind=captions],track[kind=subtitles]")
      )
        continue;
      const track = make("track");
      track.kind = "captions";
      track.srclang = c.lang;
      track.label = "Auto-generated captions — may contain errors";
      track.default = true;
      const url = URL.createObjectURL(new Blob([c.vtt], { type: "text/vtt" }));
      urls.push(url);
      track.src = url;
      video.append(track);
      tracks.push(track);
      panel.append(
        make(
          "p",
          "Auto-generated captions — may contain errors. Use the video CC control to turn them off.",
        ),
      );
    }
  const originalRoot =
    doc.querySelector("main,article,[role=main]") || doc.body;
  originalRoot.append(panel);
  return {
    reset,
    destroy() {
      reset();
      panel.remove();
      tracks.forEach((t) => t.remove());
      urls.forEach((u) => URL.revokeObjectURL(u));
    },
  };
}
if (typeof document !== "undefined") {
  const start = async () => {
    try {
      const cfg = JSON.parse(
        document.getElementById("lift-edge-config")?.textContent || "{}",
      );
      if (cfg.reach) await mountReach(cfg.reach);
    } catch {}
  };
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}
