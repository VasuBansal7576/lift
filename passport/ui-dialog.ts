/**
 * Accessible modal shell shared by "Ask this image" and the Alt+L quick panel.
 *
 * - Renders in an open shadow root: site CSS cannot restyle it and it cannot leak into the page.
 * - Styles use constructable stylesheets where available, so a strict page style-src CSP
 *   cannot block them (a plain <style> element would be).
 * - Focus is trapped inside the dialog, Esc closes it, and focus returns to what had it before.
 * - Idempotent per id: opening an already-open dialog returns null and changes nothing.
 */

export const DIALOG_CSS = `
:host{all:initial;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color-scheme:light}
.backdrop{position:fixed;inset:0;z-index:2147483647;background:rgba(18,28,36,.55);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}
.dialog{background:#ffffff;color:#14212b;border:2px solid #14405a;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.35);width:min(560px,100%);max-height:calc(100vh - 32px);overflow:auto;padding:20px;box-sizing:border-box}
h2{font-size:1.35rem;line-height:1.3;margin:0 0 8px}
p{margin:0 0 12px}
label{display:block;font-weight:600;margin:0 0 6px}
input[type=text]{width:100%;box-sizing:border-box;font:inherit;padding:10px 12px;border:2px solid #14405a;border-radius:8px;color:#14212b;background:#fff;min-height:44px}
.row{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 12px}
button{font:inherit;font-weight:600;color:#ffffff;background:#14405a;border:2px solid #14405a;border-radius:10px;min-height:48px;min-width:48px;padding:10px 16px;cursor:pointer;touch-action:manipulation}
button.secondary{background:#ffffff;color:#14405a}
button.big{flex:1 1 220px;font-size:1.15rem;min-height:64px;text-align:left}
button:focus-visible,input:focus-visible{outline:3px solid #9a3f00;outline-offset:3px}
.live{margin:12px 0 0;padding:12px;border-radius:8px;background:#eef4f7;color:#14212b;min-height:1.5em;overflow-wrap:anywhere}
.live:empty{display:none}
.muted{color:#3d4d57}
@media (prefers-color-scheme: dark){
  .dialog{background:#14212b;color:#f2f7f9;border-color:#b3dcf2}
  input[type=text]{background:#0d1820;color:#f2f7f9;border-color:#b3dcf2}
  button{background:#b3dcf2;color:#0d1820;border-color:#b3dcf2}
  button.secondary{background:#14212b;color:#b3dcf2}
  .live{background:#1f3140;color:#f2f7f9}
  .muted{color:#c9d8df}
  button:focus-visible,input:focus-visible{outline-color:#ffbf75}
}
@media (prefers-reduced-motion: no-preference){.dialog{scroll-behavior:auto}}
`;

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export interface DialogShell {
  readonly host: HTMLElement;
  readonly root: ShadowRoot;
  /** The dialog element itself (role=dialog). */
  readonly dialog: HTMLElement;
  /** Closes, removes the UI and restores focus. Safe to call more than once. */
  close(): void;
}

export interface DialogOptions {
  id: string;
  title: string;
  /** Adds the dialog's content after the heading. The first focusable element gets focus. */
  build(body: HTMLElement, shell: DialogShell): void;
  /** Element to focus on open; defaults to the first focusable control. */
  initialFocus?: (root: ShadowRoot) => HTMLElement | null | undefined;
  onClose?: () => void;
}

const adopt = (root: ShadowRoot, css: string) => {
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  } catch {
    const style = root.ownerDocument.createElement("style");
    style.textContent = css;
    root.append(style);
  }
};

export function openDialog(doc: Document, options: DialogOptions): DialogShell | null {
  if (doc.getElementById(options.id)) return null;
  const restoreTo = doc.activeElement as HTMLElement | null;
  const host = doc.createElement("div");
  host.id = options.id;
  host.lang = "en"; // Fixed diagnostic chrome; generated native content must declare its own language.
  host.setAttribute("data-lift-passport-ui", "");
  const root = host.attachShadow({ mode: "open" });
  adopt(root, DIALOG_CSS);

  const backdrop = doc.createElement("div");
  backdrop.className = "backdrop";
  const dialog = doc.createElement("section");
  dialog.className = "dialog";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  const titleId = options.id + "-title";
  dialog.setAttribute("aria-labelledby", titleId);
  const heading = doc.createElement("h2");
  heading.id = titleId;
  heading.textContent = options.title;
  dialog.append(heading);
  const body = doc.createElement("div");
  dialog.append(body);
  backdrop.append(dialog);
  root.append(backdrop);

  let closed = false;
  const shell: DialogShell = {
    host,
    root,
    dialog,
    close() {
      if (closed) return;
      closed = true;
      doc.removeEventListener("focusin", guard, true);
      host.remove();
      options.onClose?.();
      if (restoreTo && restoreTo.isConnected) restoreTo.focus({ preventScroll: true });
    },
  };

  options.build(body, shell);

  host.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      shell.close();
      return;
    }
    if (event.key !== "Tab") return;
    const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => el.offsetParent !== null || el.getClientRects().length > 0,
    );
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = root.activeElement as HTMLElement | null;
    if (event.shiftKey && (active === first || !items.includes(active as HTMLElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !items.includes(active as HTMLElement))) {
      event.preventDefault();
      first.focus();
    }
    event.stopPropagation();
  });
  // Keep focus inside even if the page moves it (for example a script focusing its own control).
  const guard = (event: FocusEvent) => {
    if (!closed && !event.composedPath().includes(host))
      root.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  };
  doc.addEventListener("focusin", guard, true);

  doc.body.append(host);
  const initial =
    options.initialFocus?.(root) ?? root.querySelector<HTMLElement>(FOCUSABLE);
  initial?.focus({ preventScroll: true });
  return shell;
}
