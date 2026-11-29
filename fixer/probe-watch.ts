/** Browser-only, read-only observation. No timers are frozen and no page events are cancelled. */
export function startProbeWatch() {
  const state = {
    tab: false,
    focusInTab: 0,
    focusChanges: 0,
    semanticChanges: 0,
    visited: new Set<Element>(),
    observer: undefined as MutationObserver | undefined,
    focus: undefined as ((event: FocusEvent) => void) | undefined,
  };
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect(),
      s = getComputedStyle(el);
    return (
      r.width > 0 &&
      r.height > 0 &&
      s.visibility !== "hidden" &&
      s.display !== "none" &&
      !el.closest('[hidden],[inert],[aria-hidden="true"]')
    );
  };
  state.focus = () => {
    if (state.tab) state.focusInTab++;
    else state.focusChanges++;
  };
  document.addEventListener("focusin", state.focus, true);
  state.observer = new MutationObserver((records) => {
    if (state.tab) return;
    for (const mutation of records)
      for (const el of state.visited) {
        const target = mutation.target;
        const removed = [...mutation.removedNodes].some(
          (n) => n === el || (n instanceof Element && n.contains(el)),
        );
        if (removed) {
          state.semanticChanges++;
          continue;
        }
        const inside = target === el || el.contains(target),
          ancestor = target instanceof Element && target.contains(el);
        if (!inside && !ancestor) continue;
        if (
          mutation.type === "characterData" ||
          (mutation.type === "childList" && inside)
        ) {
          state.semanticChanges++;
          continue;
        }
        if (mutation.type === "attributes") {
          const semantic = [
            "aria-label",
            "aria-labelledby",
            "aria-describedby",
            "alt",
            "title",
            "role",
            "tabindex",
            "hidden",
            "inert",
            "aria-hidden",
            "disabled",
            "placeholder",
          ].includes(mutation.attributeName || "");
          if (semantic || !visible(el)) state.semanticChanges++;
        }
      }
  });
  state.observer.observe(document, {
    subtree: true,
    attributes: true,
    childList: true,
    characterData: true,
  });
  (window as any).__liftProbeWatch = state;
}
export function beginProbeTab() {
  const s = (window as any).__liftProbeWatch;
  if (s) {
    s.tab = true;
    s.focusInTab = 0;
  }
}
export function endProbeTab() {
  const s = (window as any).__liftProbeWatch;
  if (s) {
    s.tab = false;
    if (s.focusInTab > 1) s.focusChanges++;
  }
}
export function rememberProbeFocus() {
  const s = (window as any).__liftProbeWatch,
    el = document.activeElement;
  if (s && el && el !== document.body) {
    s.visited.add(el);
    for (const attr of ["aria-labelledby", "aria-describedby"])
      for (const id of (el.getAttribute(attr) || "").split(/\s+/)) {
        const label = document.getElementById(id);
        if (label) s.visited.add(label);
      }
    for (const label of (el as HTMLInputElement).labels || [])
      s.visited.add(label);
  }
}
export function stopProbeWatch() {
  const s = (window as any).__liftProbeWatch;
  if (!s) return { focusChanges: 1, semanticChanges: 1 };
  s.observer.disconnect();
  document.removeEventListener("focusin", s.focus, true);
  delete (window as any).__liftProbeWatch;
  return { focusChanges: s.focusChanges, semanticChanges: s.semanticChanges };
}
