import { QUICK_ACTIONS, statesForAction, type QuickActionId } from "./ask-core.ts";
import { openDialog, type DialogShell } from "./ui-dialog.ts";

export interface QuickPanelDeps {
  doc: Document;
  /** Current L3 response states on this page (for example { overload: true }). */
  active(): Record<string, boolean>;
  /** Applies a full set of L3 response states through the existing response controller. */
  apply(states: Record<string, boolean>): void;
  /** Speaks the page summary through the existing reading-support code. */
  speakSummary(): boolean;
}

/** One line for the live region after a choice. Says what changed and how to undo it. */
export function announcementFor(id: QuickActionId, ok: boolean): string {
  const label = QUICK_ACTIONS.find((a) => a.id === id)?.label ?? id;
  if (id === "read")
    return ok
      ? "Reading the page summary aloud."
      : "Speech is not available in this browser. The page summary is shown in reading support.";
  return `${label} applied. Use Undo in the page banner to restore the page.`;
}

export function runQuickAction(id: QuickActionId, deps: QuickPanelDeps): string {
  if (id === "read") return announcementFor(id, deps.speakSummary());
  const next = statesForAction(id, deps.active());
  if (next) deps.apply(next);
  return announcementFor(id, true);
}

/** "What's hard right now?" Alt+L panel. Returns null if it is already open. */
export function openQuickPanel(deps: QuickPanelDeps): DialogShell | null {
  const { doc } = deps;
  return openDialog(doc, {
    id: "lift-passport-quick-panel",
    title: "What’s hard right now?",
    build(body, shell) {
      const intro = doc.createElement("p");
      intro.className = "muted";
      intro.textContent =
        "Choose one. Each choice changes this page. Use Undo in the page banner to restore it.";
      body.append(intro);

      const group = doc.createElement("div");
      group.className = "row";
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "What would help");

      const live = doc.createElement("p");
      live.className = "live";
      live.setAttribute("role", "status");
      live.setAttribute("aria-live", "polite");
      live.setAttribute("aria-atomic", "true");

      for (const action of QUICK_ACTIONS) {
        const b = doc.createElement("button");
        b.type = "button";
        b.className = "big";
        b.textContent = action.label;
        b.addEventListener("click", () => {
          live.textContent = runQuickAction(action.id, deps);
        });
        group.append(b);
      }

      const close = doc.createElement("button");
      close.type = "button";
      close.className = "secondary";
      close.textContent = "Close";
      close.addEventListener("click", () => shell.close());
      const closeRow = doc.createElement("div");
      closeRow.className = "row";
      closeRow.append(close);

      body.append(group, live, closeRow);
    },
  });
}
