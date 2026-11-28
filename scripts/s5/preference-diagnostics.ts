/** Recording-only readout. Every number is read from the actual current DOM/computed styles. */
export function installDiagnostics() {
  const visible = (e: Element) => {
    const r = e.getBoundingClientRect(),
      s = getComputedStyle(e);
    return (
      r.width > 0 &&
      r.height > 0 &&
      s.visibility !== "hidden" &&
      !e.closest("[data-lift-l3-ui],[data-lift-passport-diagnostics]")
    );
  };
  const text = (e: Element) =>
    (e.textContent || "").replace(/\s+/g, " ").trim();
  const paragraphs = [
    ...document.querySelectorAll<HTMLParagraphElement>("p"),
  ].filter(
    (e) =>
      visible(e) &&
      !e.closest("footer,nav,[role=contentinfo]") &&
      text(e).length >= 80,
  );
  const sample = [...paragraphs].sort(
    (a, b) => text(b).length - text(a).length,
  )[0];
  if (!sample)
    throw new Error("No readable paragraph; no preference effect claimed");
  const nearby = sample.closest("section,article,main,div") || document.body;
  const controls = [
    ...document.querySelectorAll<HTMLElement>(
      "a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button]",
    ),
  ].filter(visible);
  const target =
    controls
      .filter((e) => nearby.contains(e))
      .sort(
        (a, b) =>
          Math.abs(
            a.getBoundingClientRect().top - sample.getBoundingClientRect().top,
          ) -
          Math.abs(
            b.getBoundingClientRect().top - sample.getBoundingClientRect().top,
          ),
      )[0] || controls[0];
  const baseline = paragraphs.map((el) => ({
    el,
    font: parseFloat(getComputedStyle(el).fontSize),
  }));
  const original = {
    font: parseFloat(getComputedStyle(sample).fontSize),
    text: text(sample).slice(0, 100),
  };
  const panel = document.createElement("aside");
  panel.setAttribute("data-lift-passport-diagnostics", "");
  panel.setAttribute("aria-label", "Lift diagnostics");
  panel.style.cssText =
    "position:fixed!important;top:8px!important;right:8px!important;z-index:2147483647!important;width:430px!important;max-width:calc(100vw - 16px)!important;box-sizing:border-box!important;padding:12px 16px!important;margin:0!important;border:2px solid #89e5bd!important;border-radius:8px!important;background:#112d28!important;color:white!important;font:16px/1.45 system-ui!important;white-space:pre-line!important;pointer-events:none!important;box-shadow:0 4px 20px #0003!important";
  document.body.append(panel);
  const rgb = (s: string) =>
    s
      .match(/rgba?\(([^)]+)\)/)?.[1]
      .split(",")
      .slice(0, 3)
      .map(Number);
  const luminance = (a: number[]) =>
    a
      .map((v) => {
        v /= 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      })
      .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: number[], b: number[]) => {
    const x = luminance(a),
      y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const read = (phase: string) => {
    const s = getComputedStyle(sample),
      font = parseFloat(s.fontSize),
      r = target.getBoundingClientRect();
    const focus = getComputedStyle(target),
      fg = rgb(focus.outlineColor),
      shadow = rgb(focus.boxShadow);
    const currentTargets = [
      ...document.querySelectorAll<HTMLElement>(
        "a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button]",
      ),
    ]
      .filter(visible)
      .map((e) => e.getBoundingClientRect());
    const animations = document.getAnimations();
    const media = [
      ...document.querySelectorAll<HTMLMediaElement>("video,audio"),
    ];
    const data = {
      at: new Date().toISOString(),
      phase,
      url: location.href,
      paragraph: original.text,
      originalFont: original.font,
      font,
      scale: font / original.font,
      line: parseFloat(s.lineHeight) / font,
      letter: (parseFloat(s.letterSpacing) || 0) / font,
      word: (parseFloat(s.wordSpacing) || 0) / font,
      paragraphSpacing: (parseFloat(s.marginBottom) || 0) / font,
      minFontScale: Math.min(
        ...baseline
          .filter((b) => b.el.isConnected && visible(b.el))
          .map((b) => parseFloat(getComputedStyle(b.el).fontSize) / b.font),
      ),
      paragraphCount: baseline.length,
      target: {
        name: target.textContent?.trim().slice(0, 50),
        width: r.width,
        height: r.height,
      },
      minTargetWidth: Math.min(...currentTargets.map((r) => r.width)),
      minTargetHeight: Math.min(...currentTargets.map((r) => r.height)),
      targets: currentTargets.length,
      focusWidth: parseFloat(focus.outlineWidth),
      focusContrast: fg && shadow ? contrast(fg, shadow) : null,
      runningAnimations: animations.filter((a) => a.playState === "running")
        .length,
      animations: animations.length,
      playingAutoplay: media.filter((m) => m.autoplay && !m.paused).length,
      media: media.length,
      viewport: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    };
    panel.textContent = `LIFT DIAGNOSTICS · ${phase} · ${new URL(location.href).hostname}\nText ${data.originalFont.toFixed(2)} → ${font.toFixed(2)}px (${data.scale.toFixed(2)}×); min ${data.minFontScale.toFixed(2)}× / ${data.paragraphCount} paragraphs\nSpacing: line ${data.line.toFixed(2)}× · letters ${data.letter.toFixed(2)}em · words ${data.word.toFixed(2)}em · paragraph ${data.paragraphSpacing.toFixed(2)}em\nTarget ${r.width.toFixed(0)} × ${r.height.toFixed(0)}px; all minima ${data.minTargetWidth.toFixed(0)} × ${data.minTargetHeight.toFixed(0)} / ${data.targets}\nFocus ${data.focusWidth}px · two-colour contrast ${data.focusContrast?.toFixed(1) || "n/a"}:1\nCSS/WAAPI running ${data.runningAnimations}/${data.animations}; autoplay playing ${data.playingAutoplay}/${data.media} (0 total = absent)\nPage width ${data.scrollWidth}px / ${data.viewport}px viewport\n${data.at}`;
    return data;
  };
  (window as any).LiftDiagnostics = {
    read,
    position: () => {
      sample.scrollIntoView({ block: "start", behavior: "instant" });
      window.scrollBy({ top: -310, behavior: "instant" });
      target.focus({ preventScroll: true });
    },
    clear: () => panel.remove(),
  };
  return read("PASSPORT OFF");
}
