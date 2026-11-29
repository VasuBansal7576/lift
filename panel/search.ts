import { createHash } from "node:crypto";
import type { Observation } from "./observe.ts";
import type { PanelAction, PersonaId } from "./types.ts";
const CONTROL_ROLES = [
  "button",
  "link",
  "textbox",
  "searchbox",
  "combobox",
  "checkbox",
  "radio",
  "menuitem",
  "tab",
  "switch",
  "spinbutton",
];
const ICONS: Record<string, string> = {
  "👜": " shopping bag cart checkout ",
  "🛒": " cart basket shopping checkout ",
  "🔍": " search find ",
  "⌕": " search find ",
  "☰": " menu navigation ",
  "×": " close dismiss ",
  "✕": " close dismiss ",
  "🏠": " home ",
};
function text(value: string) {
  return value.toLowerCase().replace(/[👜🛒🔍⌕☰×✕🏠]/gu, (c) => ICONS[c] ?? c);
}
function relevance(name: string, task: string) {
  const words = task.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words
    .filter(
      (w) =>
        w.length > 1 &&
        ![
          "the",
          "and",
          "open",
          "reach",
          "find",
          "first",
          "click",
          "activate",
          "target",
          "page",
        ].includes(w),
    )
    .reduce((n, w) => n + (text(name).includes(w) ? 3 : 0), 0);
}
export interface Candidate {
  action: PanelAction;
  label: string;
  priority: number;
}
export function candidates(
  persona: PersonaId,
  task: string,
  o: Observation,
  history: PanelAction[],
): Candidate[] {
  const list: Candidate[] = [];
  const add = (action: PanelAction, label: string, priority = 0) =>
    list.push({ action, label, priority });
  if (persona === "keyboard") {
    const focused = o.items?.[0],
      control =
        focused &&
        CONTROL_ROLES.includes(focused.role) &&
        !focused.states.disabled;
    add({ type: "key", key: "Tab" }, "Next focused element", 2);
    add({ type: "key", key: "Shift+Tab" }, "Previous focused element", 1);
    if (control) {
      add(
        { type: "key", key: "Enter" },
        `Activate focused ${focused.role}: ${focused.name}`,
        relevance(focused.name, task) + 1,
      );
      add(
        { type: "key", key: "Space" },
        `Space on focused ${focused.role}`,
        relevance(focused.name, task) - 1,
      );
    }
    if (
      focused &&
      ["combobox", "menuitem", "tab", "radio", "treeitem"].includes(
        focused.role,
      )
    )
      for (const key of [
        "ArrowDown",
        "ArrowUp",
        "ArrowLeft",
        "ArrowRight",
      ] as const)
        add({ type: "key", key }, `${key} in focused widget`, -1);
    if (focused?.states.expanded)
      add({ type: "key", key: "Escape" }, "Close current widget", 0);
  } else if (persona === "blind") {
    for (const x of o.items ?? [])
      if (CONTROL_ROLES.includes(x.role) && x.name && !x.states.disabled)
        add(
          { type: "activate", role: x.role, name: x.name },
          `${x.role}: ${x.name}`,
          relevance(x.name, task),
        );
    if (o.items?.some((x) => x.states.expanded))
      add({ type: "key", key: "Escape" }, "Close expanded widget", -1);
  } else {
    for (const w of o.words ?? [])
      add(
        {
          type: "click",
          x: Math.round(w.x + w.width / 2),
          y: Math.round(w.y + w.height / 2),
        },
        w.text,
        relevance(w.text, task) +
          (w.surface === "inverted" && persona !== "low-vision" ? 2 : 0),
      );
    for (const r of o.regions ?? [])
      add(
        {
          type: "click",
          x: Math.round(r.x + r.width / 2),
          y: Math.round(r.y + r.height / 2),
        },
        `Visible region ${r.width}×${r.height}`,
        /\b(center|centre|middle)\b/i.test(task) ? 5 : 0,
      );
    // Magnification can put ordinary navigation below or beside the viewport.
    // Explore it before guessing at unrelated text; matching OCR still wins.
    add({ type: "scroll", direction: "down" }, "Scroll down", persona === "low-vision" ? 2 : 1);
    if (persona === "low-vision") {
      add({ type: "scroll", direction: "right" }, "Pan right", 1);
      add({ type: "scroll", direction: "left" }, "Pan left", -1);
    }
    add({ type: "scroll", direction: "up" }, "Scroll up", -1);
    add({ type: "key", key: "Escape" }, "Dismiss current overlay", -2);
  }
  const query = task.match(/["“]([^"”]{1,120})["”]/)?.[1];
  const focused = o.items?.some(
    (x) =>
      ["textbox", "searchbox", "combobox"].includes(x.role) &&
      x.states.focused &&
      x.name,
  );
  if (
    query &&
    persona !== "keyboard" &&
    (focused || history.at(-1)?.type === "click")
  )
    add(
      { type: "type", text: query },
      "Type the task’s quoted text into current control",
      6,
    );
  if (
    persona !== "keyboard" &&
    persona !== "blind" &&
    history.at(-1)?.type === "type"
  )
    add(
      { type: "key", key: "Enter" },
      "Confirm text entered into perceived control",
      6,
    );
  const unique = [
    ...new Map(list.map((x) => [JSON.stringify(x.action), x])).values(),
  ].sort((a, b) => b.priority - a.priority);
  // One bounded retry for physical misses. It never guarantees a hit or removes jitter.
  return persona === "tremor"
    ? unique.flatMap((c) =>
        c.action.type === "click"
          ? [c, { ...c, priority: c.priority - 0.25 }]
          : [c],
      )
    : unique;
}
export function matchCandidate(action: PanelAction, list: Candidate[]): number {
  const exact = list.findIndex(
    (c) => JSON.stringify(c.action) === JSON.stringify(action),
  );
  if (exact >= 0) return exact;
  if (action.type !== "click") return -1;
  let best = -1,
    distance = 32;
  list.forEach((c, i) => {
    if (c.action.type !== "click") return;
    const d = Math.hypot(action.x - c.action.x, action.y - c.action.y);
    if (d < distance) {
      distance = d;
      best = i;
    }
  });
  return best;
}
export function stateKey(url: string, o: Observation): string {
  const view =
    o.kind === "screenshot-ocr"
      ? {
          kind: o.kind,
          words: o.words?.map((w) => [
            w.text.toLowerCase(),
            Math.round(w.x / 32),
            Math.round(w.y / 32),
          ]),
          regions: o.regions?.map((r) => [
            Math.round(r.x / 32),
            Math.round(r.y / 32),
            Math.round(r.width / 32),
            Math.round(r.height / 32),
          ]),
        }
      : o;
  return createHash("sha256")
    .update(JSON.stringify({ url, view }))
    .digest("hex");
}
