import { randomUUID } from "node:crypto";
import { analyseLanguages } from "./languages/id.ts";
import {
  startProbeWatch,
  beginProbeTab,
  endProbeTab,
  rememberProbeFocus,
  stopProbeWatch,
} from "./probe-watch.ts";
import {
  treeTranscript,
  annotateReadingLanguages,
  type TreeReading,
} from "./hear.ts";
import { timed } from "./profile.ts";
import { collectDom } from "./dom.ts";
import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type {
  Barrier,
  Finding,
  FixerConfig,
  ScanSnapshot,
  TaskResult,
} from "./types.ts";
export function groupsFor(rule: string): Barrier[] {
  if (/contrast|color|target|focus-visible/.test(rule))
    return /target/.test(rule)
      ? ["keyboard_motor", "low_vision"]
      : ["low_vision"];
  if (/keyboard|focus|hover|tabindex/.test(rule))
    return ["keyboard_motor", "blind_sr"];
  if (/motion|autoplay|flash/.test(rule)) return ["cognitive", "low_vision"];
  return ["blind_sr"];
}
export async function collect(
  page: Page,
  c: FixerConfig,
  options: { evidence?: boolean; include?: string } = {},
): Promise<Omit<ScanSnapshot, "tasks" | "tree">> {
  const axe = await timed(options.include ? "axe_incremental" : "axe", () => {
    const builder = new AxeBuilder({ page });
    if (options.include) builder.include(options.include);
    return builder.analyze();
  });
  const findings: Finding[] = axe.violations.flatMap((v) =>
    v.nodes.map((n) => ({
      rule: v.id,
      selector: n.target.map(String).join(" >>> "),
      help: v.help,
      source: "axe" as const,
      groups: groupsFor(v.id),
    })),
  );
  // Attribute repairs can change axe's selector spelling. Track real nodes without
  // mutating their attributes; replacement nodes receive new identities.
  const keys = await page.evaluate(
    ({selectors, documentId}) => {
      const win = window as any;
      const state = (win.__liftAxeIdentity ||= {
        document: documentId,
        nodes: new WeakMap<Element, number>(),
        next: 0,
      });
      const seed = (root: Document | ShadowRoot) => {
        for (const el of root.querySelectorAll("*")) {
          if (!state.nodes.has(el)) state.nodes.set(el, ++state.next);
          if (el.shadowRoot) seed(el.shadowRoot);
        }
      };
      seed(document);
      return selectors.map((selector) => {
        try {
          let root: Document | ShadowRoot = document,
            el: Element | null = null;
          const parts = selector.split(" >>> ");
          for (let i = 0; i < parts.length; i++) {
            el = root.querySelector(parts[i]);
            if (!el) return null;
            if (i < parts.length - 1) {
              const next: Document | ShadowRoot | null =
                el.shadowRoot || (el as HTMLIFrameElement).contentDocument;
              if (!next) return null;
              root = next;
              seed(root);
            }
          }
          return el
            ? { key: `dom:${state.nodes.get(el)}`, document: state.document }
            : null;
        } catch {
          return null;
        } // Unsupported frame targets retain the conservative selector comparison.
      });
    },
    {selectors:findings.map((f) => f.selector),documentId:randomUUID()},
  );
  findings.forEach((f, i) => {
    if (keys[i]) {
      f.nodeKey = keys[i]!.key;
      f.nodeDocument = keys[i]!.document;
    }
  });
  if (options.evidence === false)
    return {
      findings,
      elements: [],
      axeIncomplete: axe.incomplete.length,
      lang: "",
      languageHint: "",
      title: "",
    };
  return collectEvidence(page, c, findings, axe.incomplete.length);
}
export async function collectEvidence(
  page: Page,
  c: FixerConfig,
  findings: Finding[],
  axeIncomplete: number,
) {
  const dom = await timed("heuristics_dom", () =>
    page.evaluate(collectDom, { ...c, findings }),
  );
  findings.push(
    ...dom.extra.map((f) => ({
      ...f,
      source: "heuristic" as const,
      groups: groupsFor(f.rule),
    })),
  );
  const language = await timed("language_id", () => analyseLanguages(dom));
  return {
    findings,
    documentText: dom.documentText,
    languageSample: dom.languageSample,
    language,
    elements: dom.elements,
    axeIncomplete,
    lang: dom.lang,
    languageHint: dom.languageHint,
    title: dom.title,
  };
}
export async function taskProbe(
  page: Page,
  c: FixerConfig,
  caption?: (text: string) => Promise<void>,
): Promise<{
  tasks: ScanSnapshot["tasks"];
  tree: string;
  reading: TreeReading;
  findings: Finding[];
}> {
  // CDP's Accessibility domain exposes Chromium's actual accessibility tree. This is not NVDA/JAWS/VoiceOver.
  const session = await page.context().newCDPSession(page);
  const ax = await session.send("Accessibility.getFullAXTree");
  const readingNodes = await annotateReadingLanguages(session, ax.nodes);
  const nodes = ax.nodes.filter((n) => !n.ignored);
  const main = nodes.find((n) => n.role?.value === "main");
  const heading = nodes.find(
    (n) => n.role?.value === "heading" && String(n.name?.value || "").trim(),
  );
  const namedControls = nodes.filter(
    (n) =>
      ["link", "button", "textbox", "combobox"].includes(
        String(n.role?.value),
      ) && String(n.name?.value || "").trim(),
  );
  const allControls = nodes.filter((n) =>
    ["link", "button", "textbox", "combobox"].includes(String(n.role?.value)),
  );
  const sr: TaskResult = {
    task: "Locate a heading/main landmark and identify every exposed link, button and text control in the Chromium accessibility tree",
    completed:
      !!(main || heading) &&
      allControls.length > 0 &&
      namedControls.length === allControls.length,
    status: "failed",
    simulation: true,
    evidence: [
      main
        ? "main landmark found"
        : heading
          ? `heading: ${heading.name?.value}`
          : "no heading/main",
      `${namedControls.length}/${allControls.length} controls named`,
    ],
  };
  sr.status = sr.completed
    ? "passed"
    : nodes.some((n) =>
          ["link", "button", "textbox", "combobox"].includes(
            String(n.role?.value),
          ),
        )
      ? "failed"
      : "not_applicable";
  const tree = nodes
    .map((n) => `${n.role?.value || ""}: ${n.name?.value || ""}`)
    .join("\n");
  if (caption) {
    await caption(`Assistive-tech SIMULATION: ${sr.evidence.join(" · ")}`);
    await page.waitForTimeout(Math.max(600, c.stepMs));
  }
  const sequence: string[] = [],
    findings: Finding[] = [];
  let namedReached = 0,
    interactive = 0;
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
    window.scrollTo(0, 0);
  });
  await page.evaluate(startProbeWatch);
  for (let i = 0; i < c.keyboardSteps; i++) {
    await page.evaluate(beginProbeTab);
    await page.keyboard.press("Tab");
    await page.evaluate(endProbeTab);
    await page.waitForTimeout(c.stepMs);
    const focus = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement | null;
      if (!e || e === document.body) return null;
      const s = getComputedStyle(e),
        r = e.getBoundingClientRect();
      const label =
        e.getAttribute("aria-label") ||
        e
          .getAttribute("aria-labelledby")
          ?.split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent)
          .join(" ") ||
        (e as HTMLInputElement).labels?.[0]?.textContent ||
        e.textContent ||
        e.getAttribute("alt") ||
        e.title ||
        e.querySelector("img")?.alt ||
        "";
      return {
        id: e.id ? "#" + CSS.escape(e.id) : e.outerHTML.slice(0, 140),
        label: label.trim().slice(0, 100),
        role: e.getAttribute("role") || e.localName,
        visible: r.width > 0 && r.height > 0,
        outline: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0,
        selector: e.id ? "#" + CSS.escape(e.id) : e.localName,
        cssFocus: (() => {
          try {
            return [...document.styleSheets].some((sheet) =>
              [...sheet.cssRules].some(
                (rule) =>
                  rule.cssText.includes(":focus") &&
                  rule.cssText.includes(e.id ? "#" + e.id : e.localName),
              ),
            );
          } catch {
            return false;
          }
        })(),
      };
    });
    await page.evaluate(rememberProbeFocus);
    if (!focus) {
      sequence.push("document");
      continue;
    }
    let announcement = { role: focus.role, name: focus.label };
    try {
      const object = await session.send("Runtime.evaluate", {
        expression: "document.activeElement",
      });
      if (object.result.objectId) {
        const partial = await session.send("Accessibility.getPartialAXTree", {
          objectId: object.result.objectId,
          fetchRelatives: false,
        });
        const node = partial.nodes.find((n) => !n.ignored);
        if (node)
          announcement = {
            role: String(node.role?.value || focus.role),
            name: String(node.name?.value || ""),
          };
        await session.send("Runtime.releaseObject", {
          objectId: object.result.objectId,
        });
      }
    } catch {
      /* DOM fallback is labelled in raw task evidence; never treated as a real screen reader */
    }
    interactive++;
    if (announcement.name && focus.visible) namedReached++;
    sequence.push(focus.id);
    if (!focus.outline && !focus.cssFocus)
      findings.push({
        rule: "focus-visible-review",
        selector: focus.selector,
        help: "No outline or obvious focus rule found; border/background focus indicators require manual review",
        source: "heuristic",
        review: true,
        groups: groupsFor("focus-visible"),
      });
    if (caption)
      await caption(
        `Keyboard only · Tab ${i + 1}: ${announcement.role} · ${announcement.name || "UNNAMED control"}`,
      );
    if (
      sequence.length >= 4 &&
      sequence.slice(-4).every((x) => x === focus.id)
    ) {
      findings.push({
        rule: "keyboard-trap-risk",
        selector: focus.selector,
        help: "Four Tab presses retained the same focus target; investigate a possible trap",
        source: "heuristic",
        review: true,
        groups: groupsFor("keyboard"),
      });
      break;
    }
  }
  // Preserve a full 160ms observation window after the final press. Earlier
  // windows overlap; asynchronous focus/name/visibility changes are withheld.
  await page.waitForTimeout(Math.max(0, 160 - c.stepMs));
  const watched = await page.evaluate(stopProbeWatch);
  const probeChanging = watched.focusChanges > 0 || watched.semanticChanges > 0;
  if (probeChanging)
    findings.push({
      rule: "probe-semantics-changing",
      selector: "html",
      help: "Focus or accessible semantics changed asynchronously during the bounded Tab observation; not judged, manual review required",
      source: "heuristic",
      review: true,
      groups: ["keyboard_motor", "blind_sr"],
    });
  const keyboard: TaskResult = {
    task: `Identify every visited control using only Tab (${c.keyboardSteps} press budget; no activation or submission)`,
    completed:
      interactive > 0 &&
      namedReached === interactive &&
      !findings.some((f) => f.rule === "keyboard-trap-risk") &&
      !probeChanging,
    status: "failed",
    simulation: true,
    evidence: [
      `${namedReached}/${interactive} visited controls named`,
      ...(probeChanging
        ? ["Asynchronous focus/semantic changes; task withheld"]
        : []),
      ...sequence,
    ],
  };
  keyboard.status = interactive
    ? keyboard.completed
      ? "passed"
      : "failed"
    : "not_applicable";
  await session.detach();
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
    window.scrollTo(0, 0);
  });
  return {
    tasks: { keyboard, screen_reader: sr },
    tree,
    findings,
    reading: {
      source: "Chromium CDP Accessibility.getFullAXTree",
      nodes: readingNodes,
      transcript: treeTranscript(ax.nodes),
    },
  };
}

export async function hoverProbe(
  page: Page,
  c: FixerConfig,
): Promise<Finding[]> {
  const candidates = await page.evaluate((limit) => {
    const selectors = new Set<string>();
    const walk = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if ("selectorText" in rule) {
          for (const part of String(rule.selectorText).split(",")) {
            const i = part.indexOf(":hover");
            if (i >= 0) selectors.add(part.slice(0, i).trim());
          }
        }
        if ("cssRules" in rule) walk((rule as CSSGroupingRule).cssRules);
      }
    };
    for (const sheet of document.styleSheets) {
      try {
        walk(sheet.cssRules);
      } catch {
        /* cross-origin CSS is inaccessible */
      }
    }
    return [...selectors]
      .filter((s) => {
        try {
          return document.querySelectorAll(s).length === 1;
        } catch {
          return false;
        }
      })
      .slice(0, limit);
  }, c.hoverProbeLimit);
  const findings: Finding[] = [];
  for (const selector of candidates) {
    const el = page.locator(selector);
    if (!(await el.isVisible().catch(() => false))) continue;
    const inspect = () =>
      el.evaluate((el) => ({
        visible: [
          ...el.querySelectorAll('a[href],button,[role="menuitem"]'),
        ].filter((e) => {
          const r = e.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            getComputedStyle(e).visibility !== "hidden"
          );
        }).length,
      }));
    try {
      await page.mouse.move(0, 0);
      const before = await inspect();
      await el.hover({ timeout: 1500 });
      const hovered = await inspect();
      await page.mouse.move(0, 0);
      if (hovered.visible > before.visible) {
        await el.focus({ timeout: 1000 });
        const focused = await inspect();
        if (focused.visible < hovered.visible)
          findings.push({
            rule: "hover-only-menu",
            selector,
            help: "Hover revealed navigation controls that focusing the trigger did not reveal; human keyboard review required",
            source: "heuristic",
            review: true,
            groups: groupsFor("hover"),
          });
      }
    } catch {
      /* unprobeable candidates are not certified */
    }
  }
  await page.mouse.move(0, 0);
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
    window.scrollTo(0, 0);
  });
  return findings;
}
