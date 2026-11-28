import type { Preferences } from "./preferences.ts";
import { contrastRatio, cssColorToRgb } from "../runtime/css-typed.js";

export const TEXT_SCALE = 1.25;
export const READING = Object.freeze({
  line: 1.5,
  paragraph: 2,
  letter: 0.12,
  word: 0.16,
});
const UI = "[data-lift-l3-ui],[data-lift-passport-diagnostics]";
const CONTROL =
  'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=combobox],[tabindex]:not([tabindex="-1"])';
export function pageElements(doc: Document): HTMLElement[] {
  const elements: HTMLElement[] = [];
  const walk = (root: Document | ShadowRoot) => {
    for (const el of root.querySelectorAll("*")) {
      if (el instanceof HTMLElement && !el.closest(UI)) elements.push(el);
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  };
  walk(doc);
  return elements;
}
export function rendered(el: Element) {
  const r = el.getBoundingClientRect(),
    s = getComputedStyle(el);
  return (
    r.width > 0 &&
    r.height > 0 &&
    s.display !== "none" &&
    s.visibility !== "hidden" &&
    !el.closest("[hidden],[inert]")
  );
}
export function effectiveBackground(el: Element | null): number[] {
  for (
    let node = el;
    node;
    node = node.parentElement || (node.getRootNode() as ShadowRoot).host
  ) {
    const color = getComputedStyle(node).backgroundColor;
    if (!color.startsWith("rgba(") || /,\s*1\s*\)$/.test(color)) {
      const rgb = cssColorToRgb(color);
      if (rgb) return rgb;
    }
  }
  return [255, 255, 255];
}
/** User-requested presentation. Every value derives from the untouched computed baseline.
 * Inline important declarations beat px-based author sheets and inline important rules;
 * originals (including priorities) are restored without discarding unrelated author edits.
 */
export function applyPresentation(doc: Document, p: Preferences) {
  const entries = pageElements(doc)
    .filter(rendered)
    .map((el) => ({
      el,
      style: getComputedStyle(el),
      rect: el.getBoundingClientRect(),
    }));
  const baseline = entries.map(({ el, style, rect }) => ({
    el,
    rect,
    font: parseFloat(style.fontSize),
    line: parseFloat(style.lineHeight) || 0,
    letter: parseFloat(style.letterSpacing) || 0,
    word: parseFloat(style.wordSpacing) || 0,
    paragraph: parseFloat(style.marginBottom) || 0,
    display: style.display,
    whiteSpace: style.whiteSpace,
  }));
  const saved = new Map<
    HTMLElement,
    Map<string, { value: string; priority: string; ours: string }>
  >();
  let stopped = false;
  const set = (el: HTMLElement, key: string, value: string) => {
    let props = saved.get(el);
    if (!props) {
      props = new Map();
      saved.set(el, props);
    }
    if (!props.has(key))
      props.set(key, {
        value: el.style.getPropertyValue(key),
        priority: el.style.getPropertyPriority(key),
        ours: value,
      });
    else props.get(key)!.ours = value;
    el.style.setProperty(key, value, "important");
    props.get(key)!.ours = el.style.getPropertyValue(key);
  };
  const hasText = (el: HTMLElement) =>
    [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()) ||
    el.matches("input,select,textarea");
  for (const b of baseline) {
    const { el } = b;
    if (
      !(hasText(el) || el.matches("p,li,h1,h2,h3,h4,h5,h6,label,blockquote")) ||
      !Number.isFinite(b.font) ||
      b.font <= 0
    )
      continue;
    const font = b.font * (p.largerText ? TEXT_SCALE : 1);
    if (p.largerText) set(el, "font-size", font + "px");
    if (p.readingSupport) {
      set(el, "line-height", Math.max(b.line, READING.line * font) + "px");
      set(
        el,
        "letter-spacing",
        Math.max(b.letter, READING.letter * font) + "px",
      );
      set(el, "word-spacing", Math.max(b.word, READING.word * font) + "px");
      if (el.matches("p"))
        set(
          el,
          "margin-bottom",
          Math.max(b.paragraph, READING.paragraph * font) + "px",
        );
    }
    if (p.largerText || p.readingSupport) {
      set(el, "overflow-wrap", "anywhere");
      if (/nowrap|^pre$/.test(b.whiteSpace))
        set(el, "white-space", el.matches("pre,code") ? "pre-wrap" : "normal");
    }
  }
  if (p.largerTargets)
    for (const b of baseline.filter((b) => b.el.matches(CONTROL))) {
      set(b.el, "min-width", "44px");
      set(b.el, "min-height", "44px");
      set(b.el, "box-sizing", "border-box");
      if (b.display === "inline" || b.display === "contents") {
        set(b.el, "display", "inline-block");
        set(b.el, "vertical-align", "middle");
      }
    }
  // Let enlarged text/targets wrap in author flex rows rather than crop or overlap fixed-height navigation.
  if (p.largerText || p.readingSupport || p.largerTargets) {
    for (const { el } of baseline) {
      const s = getComputedStyle(el);
      if (
        s.display === "block" &&
        [...el.children].some(
          (child) => getComputedStyle(child).cssFloat !== "none",
        )
      ) {
        set(el, "display", "flow-root");
        set(el, "height", "auto");
        set(el, "max-height", "none");
      }
      if (s.display.includes("flex") && s.flexWrap === "nowrap")
        set(el, "flex-wrap", "wrap");
      if (s.display.includes("flex") || s.display.includes("grid")) {
        for (const child of el.children)
          if (child instanceof HTMLElement)
            set(
              child,
              "min-width",
              p.largerTargets && child.matches(CONTROL) ? "44px" : "0px",
            );
      }
    }
    for (let pass = 0; pass < 3; pass++)
      for (const { el } of baseline) {
        const s = getComputedStyle(el),
          r = el.getBoundingClientRect();
        if (!rendered(el)) continue;
        const isTextBox =
          el.matches(
            "p,h1,h2,h3,h4,h5,h6,li,nav,header,section,article,main,div,form",
          ) && !el.matches("img,svg,canvas");
        if (isTextBox && s.position !== "absolute" && s.position !== "fixed") {
          if (
            el.scrollHeight > el.clientHeight + 1 &&
            !["auto", "scroll"].includes(s.overflowY)
          ) {
            set(el, "height", "auto");
            set(el, "max-height", "none");
          }
          if (
            r.left >= 0 &&
            r.right > doc.documentElement.clientWidth + 1 &&
            r.width > 44
          ) {
            set(el, "min-width", "0px");
            set(
              el,
              "max-width",
              Math.max(44, doc.documentElement.clientWidth - r.left) + "px",
            );
          }
        }
      }
  }
  const focused = new Map<
    HTMLElement,
    Map<string, { value: string; priority: string }>
  >();
  const clearFocus = () => {
    for (const [el, props] of focused)
      for (const [k, v] of props) {
        if (v.value) el.style.setProperty(k, v.value, v.priority);
        else el.style.removeProperty(k);
      }
    focused.clear();
  };
  const focus = (event?: Event) => {
    clearFocus();
    const el = (event?.composedPath()[0] || doc.activeElement) as HTMLElement;
    if (
      !p.focusBoost ||
      !(el instanceof HTMLElement) ||
      !el.matches(CONTROL) ||
      !rendered(el)
    )
      return;
    const bg = effectiveBackground(el.parentElement),
      black = [0, 0, 0],
      white = [255, 255, 255];
    const light = contrastRatio(white, bg) > contrastRatio(black, bg);
    const props = new Map<string, { value: string; priority: string }>();
    for (const [k, v] of Object.entries({
      "outline-style": "solid",
      "outline-width": "3px",
      "outline-color": light ? "#ffffff" : "#000000",
      "outline-offset": "3px",
      "box-shadow": `0 0 0 6px ${light ? "#000000" : "#ffffff"}`,
    })) {
      props.set(k, {
        value: el.style.getPropertyValue(k),
        priority: el.style.getPropertyPriority(k),
      });
      el.style.setProperty(k, v, "important");
    }
    focused.set(el, props);
  };
  if (p.focusBoost) {
    doc.addEventListener("focusin", focus, true);
    doc.addEventListener("focusout", clearFocus, true);
    focus();
  }
  const media: { el: HTMLMediaElement; autoplay: boolean; playing: boolean }[] =
    [];
  if (p.reducedMotion)
    for (const { el } of baseline)
      if (el instanceof HTMLMediaElement && el.autoplay) {
        media.push({ el, autoplay: el.autoplay, playing: !el.paused });
        el.pause();
        el.autoplay = false;
      }
  const animations = new Set<Animation>();
  const paused: Animation[] = [];
  if (p.reducedMotion) {
    for (const a of doc.getAnimations()) animations.add(a);
    for (const { el } of baseline)
      for (const a of el.getAnimations()) animations.add(a);
    for (const a of animations)
      if (a.playState === "running") {
        a.pause();
        paused.push(a);
      }
    for (const { el } of baseline) {
      if (getComputedStyle(el).animationName !== "none")
        set(el, "animation-play-state", "paused");
      if (getComputedStyle(el).transitionDuration !== "0s")
        set(el, "transition-duration", "0s");
    }
  }
  return {
    undo() {
      if (stopped) return;
      stopped = true;
      clearFocus();
      doc.removeEventListener("focusin", focus, true);
      doc.removeEventListener("focusout", clearFocus, true);
      for (const [el, props] of [...saved].reverse())
        for (const [key, old] of props) {
          if (
            el.style.getPropertyValue(key) !== old.ours ||
            el.style.getPropertyPriority(key) !== "important"
          )
            continue;
          if (old.value) el.style.setProperty(key, old.value, old.priority);
          else el.style.removeProperty(key);
        }
      saved.clear();
      for (const item of media) {
        item.el.autoplay = item.autoplay;
        if (item.playing) item.el.play().catch(() => {});
      }
      for (const a of paused)
        if (a.playState === "paused")
          try {
            a.play();
          } catch {}
    },
    changedElements: saved.size,
  };
}
