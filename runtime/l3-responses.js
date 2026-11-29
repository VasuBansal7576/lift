/** Transactional, conservative DOM adaptations. No innerHTML from site or network. */
export const L3_STYLE = `
[data-lift-l3-ui]{font:1rem/1.5 system-ui!important;color:#172638!important;background:#fff!important;border:2px solid #244c62!important;border-radius:12px;padding:14px!important;box-sizing:border-box;z-index:2147483646}
#lift-l3-banner{position:static!important;inset:auto!important;display:flex!important;flex-wrap:wrap;align-items:center;gap:8px;width:auto!important;max-width:100%!important;margin:8px!important;overflow-wrap:anywhere;z-index:auto;box-shadow:none}
#lift-l3-banner[hidden]{display:none!important}
#lift-l3-banner p{flex:1 1 14rem;margin:0!important;min-width:0}
#lift-l3-banner button{max-width:100%;white-space:normal;overflow-wrap:anywhere;flex:0 1 auto}
[data-lift-l3-ui] button{font:inherit!important;color:#fff!important;background:#244c62!important;border:2px solid #244c62!important;border-radius:6px;padding:8px 12px!important;margin:4px;min-height:44px;cursor:pointer}
[data-lift-l3-ui] button:focus-visible{outline:3px solid #ab4c00!important;outline-offset:3px}
[data-lift-l3-ui]{--lift-ink:#172638;--lift-surface:#fff;--lift-accent:#244c62;color:var(--lift-ink)!important;background:var(--lift-surface)!important;border-color:var(--lift-accent)!important;color-scheme:light}
[data-lift-l3-ui] button{background:var(--lift-accent)!important;border-color:var(--lift-accent)!important;touch-action:manipulation}
@media(prefers-color-scheme:dark){[data-lift-l3-ui]{--lift-ink:#eef5f3;--lift-surface:#192c35;--lift-accent:#b3dcf2;color-scheme:dark}[data-lift-l3-ui] button{color:#172638!important}[data-lift-l3-ui] button:focus-visible{outline-color:#ffbf75!important}}
html[data-lift-l3-overload] *,html[data-lift-l3-overload] *::before,html[data-lift-l3-overload] *::after{animation-play-state:paused!important;scroll-behavior:auto!important;transition-duration:0s!important}
html[data-lift-l3-reading_difficulty] :is(main,article,[role=main]) :is(p,li){line-height:1.8!important;letter-spacing:.035em!important;word-spacing:.12em!important;max-width:70ch}
html[data-lift-l3-motor_difficulty] :is(button,a,input,select,[role=button],summary){min-height:44px!important;min-width:44px!important;touch-action:manipulation}
html[data-lift-l3-motor_difficulty] :is(nav,[role=navigation]) :is(ul,[role=menu]){transition:none!important}
[data-lift-l3-line]{outline:3px solid #ab4c00!important;outline-offset:4px;background:#fff4cc!important;color:#172638!important}
@media(prefers-reduced-transparency:reduce){[data-lift-l3-ui]{backdrop-filter:none!important;opacity:1!important}}
@media(forced-colors:active){[data-lift-l3-ui],[data-lift-l3-ui] button{forced-color-adjust:auto}}
`;
const protectedSelector =
  "[data-lift-essential], [role=alert], [role=dialog], dialog, [aria-live], form, footer";
const protectedNode = (el) =>
  !!(el.closest(protectedSelector) || el.querySelector(protectedSelector));
export function extractSummary(doc) {
  const nodes = [
    ...(
      doc.querySelector("main,article,[role=main]") || doc.body
    ).querySelectorAll("p"),
  ].filter(
    (el) => !el.closest("form,[data-lift-l3-ui],[contenteditable], [hidden]"),
  );
  return (
    nodes
      .map((el) => el.textContent.trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(" ")
      .slice(0, 650) ||
    "No article text found. Follow the headings and the main task on this page."
  );
}
/** Speaks text with the browser's speech synthesis, replacing anything already speaking. */
export function speakText(win, text, language = "en") {
  if (!win.speechSynthesis || !win.SpeechSynthesisUtterance) return false;
  let lang;
  try { lang = Intl.getCanonicalLocales(language)[0]; } catch { return false; }
  if (!lang || ["und", "mul", "zxx"].includes(lang.split("-")[0])) return false;
  const voices = win.speechSynthesis.getVoices?.() || [];
  const voice = voices.find(v => v.lang.toLowerCase() === lang.toLowerCase()) || voices.find(v => v.lang.split("-")[0].toLowerCase() === lang.split("-")[0].toLowerCase());
  if (!voice) return false;
  win.speechSynthesis.cancel();
  const utterance = new win.SpeechSynthesisUtterance(text);
  utterance.lang = lang; utterance.voice = voice;
  win.speechSynthesis.speak(utterance);
  return true;
}
/** @param {any} doc
 * @param {{undo?:Function, keep?:Function, summarize?:Function, uiPlacement?:string, uiHost?:Element, allowContentHiding?:boolean}} [options]
 */
export function createResponses(doc, { undo, keep, summarize, uiPlacement = "prepend", uiHost, allowContentHiding = true } = {}) {
  const win = doc.defaultView;
  let patches = [],
    media = [],
    animations = [],
    nodes = [],
    cleanup = [],
    active = {},
    focusLine = null,
    lastHeading = "",
    stepIndex = 0,
    persistentCount = 0,
    gestureUntil = 0;
  const userPlayback = new WeakSet();
  const own = (el) => {
    el.setAttribute("data-lift-l3-ui", "");
    el.lang = "en";
    nodes.push(el);
    return el;
  };
  const make = (tag, text) => {
    const el = doc.createElement(tag);
    if (text) el.textContent = text;
    return el;
  };
  const attr = (el, key, value) => {
    const old = el.getAttribute(key);
    patches.push(() =>
      old == null ? el.removeAttribute(key) : el.setAttribute(key, old),
    );
    if (value == null) el.removeAttribute(key);
    else el.setAttribute(key, value);
  };
  const listen = (el, event, fn, opts) => {
    el.addEventListener(event, fn, opts);
    cleanup.push(() => el.removeEventListener(event, fn, opts));
  };
  const button = (text, fn) => {
    const b = make("button", text);
    b.type = "button";
    listen(b, "click", fn);
    return b;
  };
  // Server CSS pre-application becomes this controller's reversible transaction.
  if (doc.documentElement.hasAttribute("data-lift-l3-edge")) {
    for (const key of [...doc.documentElement.attributes].map((a) => a.name))
      if (key.startsWith("data-lift-l3-"))
        doc.documentElement.removeAttribute(key);
  }
  let style = doc.createElement("style");
  style.textContent = L3_STYLE;
  const nonce =
    doc.querySelector("#lift-l3-config")?.nonce ||
    doc.querySelector("script[nonce]")?.nonce;
  let sheet = null;
  if (win.CSSStyleSheet && "adoptedStyleSheets" in doc)
    try {
      sheet = new win.CSSStyleSheet();
      sheet.replaceSync(L3_STYLE);
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
    } catch {
      sheet = null;
    }
  if (!sheet) {
    if (nonce) style.nonce = nonce;
    doc.head.append(style);
  }
  const banner = make("section");
  banner.id = "lift-l3-banner";
  banner.lang = "en";
  banner.setAttribute("data-lift-l3-ui", "");
  banner.setAttribute("aria-label", "Page adaptations");
  banner.hidden = true;
  const live = make("p");
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");
  live.setAttribute("aria-atomic", "true");
  banner.append(
    live,
    button("Undo", () => undo?.()),
    button("Keep always", () => keep?.()),
  );
  if (uiPlacement === "append") doc.body.append(banner);
  else doc.body.prepend(banner);
  function restore() {
    cleanup.splice(persistentCount).forEach((fn) => fn());
    for (const restore of patches.reverse()) restore();
    patches = [];
    for (const el of nodes) el.remove();
    nodes = [];
    for (const [el, muted, playing] of media) {
      el.muted = muted;
      if (playing) {
        try {
          el.play()?.catch(() => {});
        } catch {}
      }
    }
    media = [];
    for (const animation of animations)
      try {
        animation.play();
      } catch {}
    animations = [];
    focusLine?.removeAttribute("data-lift-l3-line");
    focusLine = null;
    win.speechSynthesis?.cancel();
  }
  function apply(states) {
    if (JSON.stringify(active) === JSON.stringify(states)) return;
    restore();
    active = { ...states };
    for (const [need, on] of Object.entries(states))
      attr(doc.documentElement, `data-lift-l3-${need}`, on ? "" : null);
    const any = Object.values(states).some(Boolean);
    banner.hidden = !any;
    live.textContent = any ? "We simplified this page" : "Page restored";
    if (!any) return;
    if (states.overload) {
      for (const el of doc.querySelectorAll("audio,video")) {
        media.push([el, el.muted, !el.paused]);
        el.muted = true;
        if (
          !userPlayback.has(el) &&
          (el.autoplay || el.hasAttribute("autoplay"))
        ) {
          try {
            el.pause();
          } catch {}
          attr(el, "autoplay", null);
        }
      }
      for (const animation of doc.getAnimations?.() || [])
        if (animation.playState === "running") {
          animations.push(animation);
          animation.pause();
        }
      for (const carousel of doc.querySelectorAll(
        "[aria-roledescription=carousel], [data-carousel], .carousel, .swiper",
      )) {
        // Cooperating carousel libraries expose their actual autoplay API; no invented universal stop.
        const bootstrap = win.bootstrap?.Carousel?.getInstance?.(carousel);
        if (bootstrap && carousel.getAttribute("data-bs-ride") === "carousel") {
          bootstrap.pause();
          patches.push(() => bootstrap.cycle());
        }
        const autoplay = carousel.swiper?.autoplay;
        if (autoplay?.running && autoplay.stop && autoplay.start) {
          autoplay.stop();
          patches.push(() => autoplay.start());
        }
        carousel.dispatchEvent(
          new win.CustomEvent("lift:pause-carousel", { bubbles: true }),
        );
      }
      for (const el of doc.querySelectorAll(
        "aside, [data-lift-promo], [data-lift-marketing], [role=complementary]",
      ))
        if (allowContentHiding && !protectedNode(el) && !el.contains(doc.activeElement))
          attr(el, "hidden", "");
      for (const el of doc.querySelectorAll("details[open]"))
        if (allowContentHiding && !el.contains(doc.activeElement) && !protectedNode(el))
          attr(el, "open", null);
    }
    if (states.reading_difficulty) {
      const support = own(make("section"));
      support.setAttribute("aria-label", "Reading support");
      const sourceLabel = make("p", "Extractive fallback summary (source excerpt)");
      sourceLabel.lang = "en";
      const summary = make("p", extractSummary(doc));
      summary.lang = doc.documentElement.lang || "und";
      support.append(make("h2", "Reading support"), sourceLabel, summary);
      if (summarize)
        support.append(
          make(
            "p",
            "Requesting an AI summary sends only this article excerpt to the summary provider. Form entries and interaction signals are excluded.",
          ),
        );
      if (summarize)
        support.append(
          button("Request plain-language summary", async () => {
            sourceLabel.textContent = "Preparing summary…";
            try {
              const result = await summarize(extractSummary(doc));
              if (support.isConnected) {
                if (!result.extractive && !result.gate?.pass) throw new Error("Ungated summary");
                summary.textContent = result.text;
                summary.lang = result.language || doc.documentElement.lang || "und";
                sourceLabel.textContent = result.source;
              }
            } catch {
              if (support.isConnected) {
                summary.textContent = extractSummary(doc);
                summary.lang = doc.documentElement.lang || "und";
                sourceLabel.textContent = "Extractive fallback summary (source excerpt retained)";
              }
            }
          }),
        );
      if (win.speechSynthesis && win.SpeechSynthesisUtterance)
        support.append(
          button("Read summary aloud", () => {
            if (!speakText(win, summary.textContent, summary.lang))
              sourceLabel.textContent = `No installed voice for ${summary.lang}; text retained.`;
          }),
          button("Stop reading", () => win.speechSynthesis.cancel()),
        );
      support.append(
        button("Line focus", () => {
          const paragraphs = [
            ...doc.querySelectorAll("main p,article p"),
          ].filter((p) => !p.closest("[data-lift-l3-ui]"));
          if (!paragraphs.length) return;
          focusLine?.removeAttribute("data-lift-l3-line");
          focusLine = paragraphs[stepIndex++ % paragraphs.length];
          focusLine.setAttribute("data-lift-l3-line", "");
          focusLine.scrollIntoView?.({ block: "center", behavior: "instant" });
        }),
      );
      const terms = [...doc.querySelectorAll("abbr[title],dfn[title]")].slice(
        0,
        12,
      );
      if (terms.length) {
        support.append(make("h3", "Jargon glossary"));
        for (const term of terms)
          support.append(make("p", `${term.textContent}: ${term.title}`));
      }
      const host = uiHost || doc.querySelector("main,article,[role=main]") || doc.body;
      if (uiPlacement === "append") host.append(support);
      else host.prepend(support);
    }
    if (states.motor_difficulty) {
      let selected = null;
      const zones = [
        ...doc.querySelectorAll(
          "[ondrop],[data-dropzone],[aria-dropeffect]:not([aria-dropeffect=none])",
        ),
      ];
      if (zones.length && win.DataTransfer && win.DragEvent) {
        for (const el of doc.querySelectorAll("[draggable=true]")) {
          attr(el, "draggable", "false");
          const select = own(make("span"));
          select.append(
            button("Select item for click move", () => {
              selected = el;
              select.setAttribute("role", "status");
              select.append(
                make("span", " Item selected. Choose a destination."),
              );
            }),
          );
          el.after(select);
        }
        for (const zone of zones) {
          const drop = own(make("span"));
          drop.append(
            button("Move selected item here", () => {
              if (!selected) return;
              const dataTransfer = new win.DataTransfer();
              selected.dispatchEvent(
                new win.DragEvent("dragstart", { bubbles: true, dataTransfer }),
              );
              zone.dispatchEvent(
                new win.DragEvent("dragover", {
                  bubbles: true,
                  cancelable: true,
                  dataTransfer,
                }),
              );
              zone.dispatchEvent(
                new win.DragEvent("drop", {
                  bubbles: true,
                  cancelable: true,
                  dataTransfer,
                }),
              );
              selected.dispatchEvent(
                new win.DragEvent("dragend", { bubbles: true, dataTransfer }),
              );
              selected = null;
            }),
          );
          zone.after(drop);
        }
      }
      for (const trigger of doc.querySelectorAll(
        "[aria-expanded][aria-controls]",
      )) {
        const panel = doc.getElementById(trigger.getAttribute("aria-controls"));
        if (!panel || trigger.closest("[data-lift-l3-ui]")) continue;
        // Real controls keep their own click handler; only bridge hover-only triggers.
        const bridge = () => {
          if (trigger.getAttribute("aria-expanded") !== "true") {
            attr(trigger, "aria-expanded", "true");
            attr(panel, "hidden", null);
          }
        };
        listen(trigger, "click", bridge);
      }
      doc.dispatchEvent(
        new win.CustomEvent("lift:motor-support", {
          detail: { clickNotHover: true, dragAlternative: true },
        }),
      );
    }
    if (states.time_pressure) {
      for (const timer of doc.querySelectorAll(
        "[role=timer], .countdown, [data-countdown]",
      )) {
        if (protectedNode(timer) || timer.contains(doc.activeElement)) continue;
        const replacement = own(
          make(
            "p",
            `Timer display paused at ${timer.textContent.trim().slice(0, 60)}. Request more time if needed.`,
          ),
        );
        timer.after(replacement);
        attr(timer, "hidden", "");
      }
      for (const el of doc.querySelectorAll(
        "[data-lift-marketing], .urgency, [data-urgency]",
      ))
        if (!protectedNode(el) && !el.contains(doc.activeElement))
          attr(el, "hidden", "");
      // Host integration is required for authoritative expiry; never monkeypatch global timers.
      doc.dispatchEvent(
        new win.CustomEvent("lift:extend-timeout", {
          detail: { multiplier: 3, source: "flagsmith" },
          bubbles: true,
        }),
      );
    }
    if (states.lost_memory) {
      const heading =
        lastHeading ||
        doc.querySelector("main h1,article h1,h1")?.textContent?.trim() ||
        doc.title;
      const recap = own(make("section"));
      recap.setAttribute("aria-label", "Where was I");
      recap.append(
        make("h2", "Where was I?"),
        make(
          "p",
          `You were at “${heading}”. Your entries are still on this page.`,
        ),
      );
      recap.append(
        button("Return to task", () => {
          const field = doc.querySelector(
            "form input:not([type=hidden]),main button,main a,main",
          );
          field?.focus({ preventScroll: false });
        }),
      );
      banner.before(recap);
    }
    if (states.form_struggle || states.overload) {
      for (const form of doc.forms) {
        if (states.form_struggle) {
          const help = own(make("section"));
          help.setAttribute("role", "status");
          help.setAttribute("aria-label", "Guided form help");
          help.append(
            make("h2", "Let’s finish one field at a time"),
            make(
              "p",
              "Check the required fields. Your entries have been kept.",
            ),
          );
          help.append(
            button("Go to next field needing help", () => {
              const invalid = [...form.elements].find(
                (el) => el.willValidate && !el.validity.valid,
              );
              const group = invalid?.closest("fieldset");
              if (group?.hidden) attr(group, "hidden", null);
              invalid?.focus();
              invalid?.reportValidity?.();
            }),
          );
          form.prepend(help);
          for (const input of form.elements)
            if (input.willValidate) {
              attr(
                input,
                "aria-describedby",
                (
                  (input.getAttribute("aria-describedby") || "") +
                  " " +
                  (help.id || (help.id = `lift-help-${crypto.randomUUID()}`))
                ).trim(),
              );
            }
        }
        const fieldsets = [...form.querySelectorAll(":scope > fieldset")];
        if (fieldsets.length > 1) {
          const wizard = own(make("section"));
          wizard.setAttribute("aria-label", "Form steps");
          let index = Math.max(
            0,
            fieldsets.findIndex((el) => el.contains(doc.activeElement)),
          );
          const status = make("p");
          status.setAttribute("role", "status");
          const submitters = [
            ...form.querySelectorAll(
              "button[type=submit],input[type=submit],button:not([type])",
            ),
          ].filter((el) => !el.closest("[data-lift-l3-ui]"));
          const show = () => {
            fieldsets.forEach((el, i) => {
              if (el.hidden !== (i !== index))
                attr(el, "hidden", i === index ? null : "");
            });
            submitters.forEach((el) =>
              attr(el, "hidden", index === fieldsets.length - 1 ? null : ""),
            );
            status.textContent = `Step ${index + 1} of ${fieldsets.length}`;
          };
          wizard.append(
            status,
            button("Previous step", () => {
              index = Math.max(0, index - 1);
              show();
            }),
            button("Next step", () => {
              const invalid = [...fieldsets[index].elements].find(
                (el) => el.willValidate && !el.validity.valid,
              );
              if (invalid) {
                invalid.focus();
                invalid.reportValidity();
                return;
              }
              index = Math.min(fieldsets.length - 1, index + 1);
              show();
            }),
          );
          form.prepend(wizard);
          show();
        }
      }
    }
  }
  const observer = new win.MutationObserver((records) => {
    const selector =
      "video,audio,form,aside,[role=timer],[aria-roledescription=carousel]";
    if (!Object.values(active).some(Boolean)) return;
    if (
      records.some((r) =>
        [...r.addedNodes].some(
          (n) =>
            n.nodeType === 1 &&
            !n.closest?.("[data-lift-l3-ui]") &&
            (n.matches?.(selector) || n.querySelector?.(selector)),
        ),
      )
    ) {
      const saved = { ...active };
      active = {};
      apply(saved);
    }
  });
  observer.observe(doc.body, { childList: true, subtree: true });
  const remember = (e) => {
    const heading = e.target
      .closest?.("section,article,main")
      ?.querySelector("h1,h2,h3");
    if (heading) lastHeading = heading.textContent.trim().slice(0, 100);
  };
  listen(doc, "focusin", remember);
  const gesture = () => {
    gestureUntil = Date.now() + 1500;
  };
  listen(doc, "pointerdown", gesture, true);
  listen(doc, "keydown", gesture, true);
  listen(
    doc,
    "play",
    (e) => {
      if (Date.now() < gestureUntil) userPlayback.add(e.target);
    },
    true,
  );
  persistentCount = cleanup.length;
  return {
    apply,
    restore: () => apply({}),
    speak: (text, language = "en") => speakText(win, text, language),
    destroy() {
      observer.disconnect();
      restore();
      cleanup.forEach((fn) => fn());
      banner.remove();
      style.remove();
      if (sheet)
        doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(
          (s) => s !== sheet,
        );
    },
    get active() {
      return { ...active };
    },
  };
}
