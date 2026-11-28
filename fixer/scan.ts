import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type {
  Barrier,
  ElementEvidence,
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
): Promise<Omit<ScanSnapshot, "tasks" | "tree">> {
  const axe = await new AxeBuilder({ page }).analyze();
  const findings: Finding[] = axe.violations.flatMap((v) =>
    v.nodes.map((n) => ({
      rule: v.id,
      selector: n.target.map(String).join(" >>> "),
      help: v.help,
      source: "axe" as const,
      groups: groupsFor(v.id),
    })),
  );
  const dom = await page.evaluate(({ maxElements, targetSize, findings }) => {
    const failed = new Map<Element, string[]>();
    for (const f of findings) {
      if (f.selector.includes(" >>> ")) continue;
      try { for (const el of document.querySelectorAll(f.selector)) failed.set(el, [...(failed.get(el) || []), f.rule]); } catch {}
    }
    const selector = (el: Element): string => {
      if (
        el.id &&
        document.querySelectorAll("#" + CSS.escape(el.id)).length === 1
      )
        return "#" + CSS.escape(el.id);
      const parts: string[] = [];
      let node: Element | null = el;
      while (node && node !== document.documentElement) {
        const siblings = node.parentElement
          ? [...node.parentElement.children]
          : [node];
        // Ancestors use positional selectors; the final target keeps its semantic type.
        // Runtime guards still check the actual matched element and reject structural hosts.
        parts.unshift(
          `${node === el ? node.localName : ""}:nth-child(${siblings.indexOf(node) + 1})`,
        );
        node = node.parentElement;
      }
      return ":root > " + parts.join(" > ");
    };
    const visible = (e: Element) => {
      const r = e.getBoundingClientRect(),
        s = getComputedStyle(e);
      return (
        r.width > 0 &&
        r.height > 0 &&
        s.visibility !== "hidden" &&
        s.display !== "none" &&
        !e.closest('[hidden],[inert],[aria-hidden="true"]')
      );
    };
    const named = (e: Element) =>
      !!(
        e.getAttribute("aria-label")?.trim() ||
        e
          .getAttribute("aria-labelledby")
          ?.split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent)
          .join("")
          .trim() ||
        e.getAttribute("title")?.trim() ||
        (!e.matches("input,select,textarea") && e.textContent?.trim()) ||
        Array.from((e as HTMLInputElement).labels || []).some((l) =>
          l.textContent?.trim(),
        ) ||
        e.querySelector('img[alt]:not([alt=""])') ||
        e.getAttribute("alt")?.trim() ||
        (["submit", "reset", "button"].includes((e as HTMLInputElement).type) &&
          (e as HTMLInputElement).value)
      );
    const elements: ElementEvidence[] = [];
    const extra: {
      rule: string;
      selector: string;
      help: string;
      review?: boolean;
    }[] = [];
    for (const el of [...document.querySelectorAll("body *")].slice(
      0,
      maxElements,
    )) {
      if (
        !visible(el) &&
        !(
          el.matches(
            'a[href],button,input:not([type="hidden"]),select,textarea,img',
          ) &&
          el.getClientRects().length &&
          getComputedStyle(el).visibility !== "hidden" &&
          !el.closest('[hidden],[inert]')
        )
      )
        continue;
      const tag = el.localName,
        s = getComputedStyle(el),
        r = el.getBoundingClientRect(),
        sel = selector(el);
      const input = el.matches('input:not([type="hidden"]),select,textarea'),
        image = tag === "img";
      const control = image
        ? (el.closest('a[href],button,[role="button"]') as HTMLElement | null)
        : null;
      const link = image
        ? (el.closest("a[href]") as HTMLAnchorElement | null)
        : null;
      const labelOf = (a: HTMLElement) =>
        (a.getAttribute("aria-label") || a.title || a.innerText || "")
          .trim()
          .replace(/\s+/g, " ");
      const usefulLabel = (label: string) =>
        !!label &&
        label.length <= 125 &&
        !/^(?:read more|learn more|full story|more|here|click here|view|details|continue|shop now)[.!…]*$/i.test(
          label,
        ) &&
        !/(?:\.\.\.|…)\s*$/.test(label);
      const linkText = control
        ? (control.innerText || "").trim().replace(/\s+/g, " ")
        : "";
      const ownLabel = control ? labelOf(control) : "";
      const relatedLink =
        link &&
        [...document.querySelectorAll<HTMLAnchorElement>("a[href]")]
          .filter(
            (a) =>
              a !== link && a.href === link.href && usefulLabel(labelOf(a)),
          )
          .sort(
            (a, b) =>
              Number(!!b.closest("h1,h2,h3,h4")) -
              Number(!!a.closest("h1,h2,h3,h4")),
          )[0];
      const nearby =
        control?.closest("article,li,figure,[class*=card]") ||
        control?.parentElement;
      const headings = nearby?.querySelectorAll("h1,h2,h3,h4");
      const headline =
        headings?.length === 1
          ? headings[0].textContent?.trim().replace(/\s+/g, " ") || ""
          : "";
      const purposeText = usefulLabel(ownLabel)
        ? ownLabel
        : relatedLink
          ? labelOf(relatedLink)
          : usefulLabel(headline)
            ? headline
            : "";
      const product = image
        ? el.closest('[itemtype*="Product"],[class*="product"]') ||
          (link && /\/(?:products?|items?)\//i.test(link.pathname)
            ? el.closest('[class*="card"],article')
            : null)
        : null;
      const productTitle = product?.querySelector<HTMLElement>(
        '[itemprop="name"],h2 a[title],h3 a[title],h4 a[title],h2,h3,h4',
      );
      const productName = (
        productTitle?.getAttribute("title") ||
        productTitle?.querySelector("[title]")?.getAttribute("title") ||
        productTitle?.textContent ||
        ""
      )
        .trim()
        .replace(/\s+/g, " ");
      const isLogo =
        image &&
        /(?:^|[/_.\s-])(?:logo|brand|wordmark)(?:[/_.\s-]|$)/i.test(
          [el.id, el.className, (el as HTMLImageElement).src].join(" "),
        );
      const logoBrand = isLogo
        ? document.querySelector<HTMLMetaElement>(
            'meta[property="og:site_name"]',
          )?.content || ""
        : "";
      const activationHandler = typeof (el as HTMLElement).onclick === "function" || Boolean((window as any).__liftActivation?.has(el, "click"));
      const clickable =
        el.matches('[onclick],[role="button"],[role="link"]') ||
        (s.cursor === "pointer" && ["div", "span"].includes(tag));
      let css: ElementEvidence["css"];
      if (
        /^[a-zA-Z_][\w-]{0,63}$/.test(el.id) &&
        document.querySelectorAll("#" + CSS.escape(el.id)).length === 1
      )
        css = { tag, id: el.id };
      else {
        const classes = [...el.classList]
          .filter((x) => /^[a-zA-Z_][\w-]{0,63}$/.test(x))
          .slice(0, 5);
        if (
          classes.length &&
          document.querySelectorAll(
            tag + classes.map((x) => "." + CSS.escape(x)).join(""),
          ).length === 1
        )
          css = { tag, classes };
      }
      if (!css) {
        const path: number[] = [];
        let node: Element | null = el;
        while (node && node !== document.documentElement) {
          path.unshift([...node.parentElement!.children].indexOf(node) + 1);
          node = node.parentElement;
        }
        if (path.length <= 64) css = { path };
      }
      let background: string | null = null,
        ancestor: Element | null = el,
        unknown = false;
      while (ancestor) {
        const a = getComputedStyle(ancestor);
        if (a.backgroundImage !== "none" || Number(a.opacity) < 1) {
          unknown = true;
          break;
        }
        if (
          a.backgroundColor !== "rgba(0, 0, 0, 0)" &&
          a.backgroundColor !== "transparent"
        ) {
          background = a.backgroundColor;
          break;
        }
        ancestor = ancestor.parentElement;
      }
      if (!background && !unknown) background = "rgb(255, 255, 255)";
      if (unknown) background = null;
      let surroundingBackground: string | null = null;
      let parent = el.parentElement;
      while (parent) {
        const ps = getComputedStyle(parent);
        if (ps.backgroundImage !== "none" || Number(ps.opacity) < 1) break;
        if (
          ps.backgroundColor !== "rgba(0, 0, 0, 0)" &&
          ps.backgroundColor !== "transparent"
        ) {
          surroundingBackground = ps.backgroundColor;
          break;
        }
        parent = parent.parentElement;
      }
      if (!parent) surroundingBackground = "rgb(255, 255, 255)";
      const ownText = [...el.childNodes].some(
        (n) => n.nodeType === 3 && n.textContent?.trim(),
      );
      if (
        input ||
        image ||
        el.matches("a,button,[tabindex]") ||
        clickable ||
        ownText ||
        (tag === "div" && el.querySelector("h1"))
      )
        elements.push({
          selector: sel,
          tag,
          id: el.id,
          css,
          text: (el.textContent || "").trim().slice(0, 160),
          context: (
            (input && el.parentElement?.querySelectorAll("input,select,textarea").length === 1
              ? el.parentElement.querySelector("label:not([for])")?.textContent : "") ||
            el.closest("figure")?.textContent ||
            el.previousElementSibling?.textContent ||
            ""
          )
            .trim()
            .slice(0, 180),
          placeholder:
            el.getAttribute("placeholder") ||
            (tag === "select" &&
            /choose|select|pick|menu|search|filter/i.test(
              (el as HTMLSelectElement).options[0]?.text || "",
            )
              ? (el as HTMLSelectElement).options[0].text
                  .replace(/[-<>→]+/g, "")
                  .trim()
              : ""),
          title: el.getAttribute("title") || "",
          lang: el.closest("[lang]")?.getAttribute("lang") || "",
          src: image
            ? (el as HTMLImageElement).currentSrc ||
              (el as HTMLImageElement).src
            : undefined,
          href: (el.closest("a[href]") as HTMLAnchorElement | null)?.href,
          linkText,
          purposeText,
          productName,
          isLogo,
          logoBrand,
          anchorSelector: el.closest("a[href]")
            ? selector(el.closest("a[href]")!)
            : undefined,
          naturalWidth: image
            ? (el as HTMLImageElement).naturalWidth
            : undefined,
          naturalHeight: image
            ? (el as HTMLImageElement).naturalHeight
            : undefined,
          figcaption: el
            .closest("figure")
            ?.querySelector("figcaption")
            ?.textContent?.trim()
            .slice(0, 200),
          icon:
            el.querySelector("svg title")?.textContent ||
            el.querySelector("use")?.getAttribute("href") ||
            el.getAttribute("data-icon") ||
            [...el.classList].filter((x) => /^(?:fa-|icon-)/.test(x)).join(" "),
          fieldName: el.getAttribute("name") || el.id,
          alt: el.getAttribute("alt"),
          image,
          imageLoaded:
            !image ||
            ((el as HTMLImageElement).complete &&
              (el as HTMLImageElement).naturalWidth > 0),
          input,
          named: named(el) && !(failed.get(el) || []).some(rule => ["link-name", "button-name", "label", "select-name"].includes(rule)),
          failedRules: failed.get(el) || [],
          role: el.getAttribute("role") || "",
          color: s.color,
          background,
          surroundingBackground,
          fontSize: parseFloat(s.fontSize),
          weight: parseInt(s.fontWeight) || 400,
          width: r.width,
          height: r.height,
          activationHandler,
          redundantAlt: image && !!el.getAttribute("alt")?.trim() &&
            !!linkText && linkText.toLocaleLowerCase() === el.getAttribute("alt")!.trim().toLocaleLowerCase(),
          hiddenFocusable: el.getAttribute("aria-hidden") === "true" &&
            el.matches('a[href],button,input:not([type="hidden"]),select,textarea') &&
            !(el as HTMLInputElement).disabled,
          mainCandidate: tag === "div" && !el.hasAttribute("role") &&
            !document.querySelector('main,[role="main"]') &&
            document.querySelectorAll("h1").length === 1 && !!el.querySelector("h1") &&
            !el.closest("header,footer,nav,aside") && !el.querySelector("header,footer,nav,aside") &&
            (el.textContent || "").trim().length > (document.body.textContent || "").trim().length / 2 &&
            ![...el.children].some(child => child.querySelector("h1") &&
              (child.textContent || "").trim().length > (document.body.textContent || "").trim().length / 2),
          clickable,
          hasClickHandler: el.hasAttribute("onclick") || typeof (el as HTMLElement).onclick === "function",
          tabIndex: (el as HTMLElement).tabIndex,
        });
      if (
        el.matches(
          'a[href],button,input:not([type="hidden"]),select,[role="button"]',
        ) &&
        Math.min(r.width, r.height) < targetSize
      )
        extra.push({
          rule: "small-target",
          selector: sel,
          help: `Target smaller than ${targetSize}px; spacing exceptions need review`,
          review: true,
        });
      if (
        clickable &&
        !el.matches("a[href],button,input,select,textarea,summary") &&
        (el as HTMLElement).tabIndex < 0
      )
        extra.push({
          rule: "keyboard-unreachable",
          selector: sel,
          help: "Possible click control outside the tab order; verify intended behaviour",
          review: true,
        });
      if (el.matches("video[autoplay],audio[autoplay]"))
        extra.push({
          rule: "autoplay",
          selector: sel,
          help: "Autoplay media detected; sound and pause controls require manual review",
          review: true,
        });
      if (
        s.animationName !== "none" &&
        parseFloat(s.animationDuration) > 0 &&
        parseFloat(s.animationDuration) < 0.34
      )
        extra.push({
          rule: "flashing-risk",
          selector: sel,
          help: "Fast animation detected; luminance/area flash threshold is NOT measured",
          review: true,
        });
    }
    return {
      elements,
      extra,
      lang: document.documentElement.lang,
      languageHint:
        document
          .querySelector('meta[http-equiv="content-language" i]')
          ?.getAttribute("content") || "",
      title: document.title,
    };
  }, { ...c, findings });
  findings.push(
    ...dom.extra.map((f) => ({
      ...f,
      source: "heuristic" as const,
      groups: groupsFor(f.rule),
    })),
  );
  return {
    findings,
    elements: dom.elements,
    axeIncomplete: axe.incomplete.length,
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
  findings: Finding[];
}> {
  // CDP's Accessibility domain exposes Chromium's actual accessibility tree. This is not NVDA/JAWS/VoiceOver.
  const session = await page.context().newCDPSession(page);
  const ax = await session.send("Accessibility.getFullAXTree");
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
  for (let i = 0; i < c.keyboardSteps; i++) {
    await page.keyboard.press("Tab");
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
  const keyboard: TaskResult = {
    task: `Identify every visited control using only Tab (${c.keyboardSteps} press budget; no activation or submission)`,
    completed:
      interactive > 0 &&
      namedReached === interactive &&
      !findings.some((f) => f.rule === "keyboard-trap-risk"),
    status: "failed",
    simulation: true,
    evidence: [
      `${namedReached}/${interactive} visited controls named`,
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
  return { tasks: { keyboard, screen_reader: sr }, tree, findings };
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
