import type { ElementEvidence, Finding, FixerConfig } from "./types.ts";
/** Browser-only evidence shared by the fixer, passport and agent-readiness. */
export function collectDom({ maxElements, targetSize, findings }: Pick<FixerConfig, "maxElements" | "targetSize"> & { findings?: Finding[] }) {
  const failed = new Map<Element, string[]>();
  for (const f of findings || []) {
    if (f.selector.includes(" >>> ")) continue;
    try { for (const el of document.querySelectorAll(f.selector)) failed.set(el, [...(failed.get(el) || []), f.rule]); } catch {}
  }
  const selector = (el: Element): string => {
    if (
      el.id &&
      document.querySelectorAll("#" + CSS.escape(el.id)).length === 1
    )
      return "#" + CSS.escape(el.id);
    const classes = [...el.classList].filter(x => /^[a-zA-Z_][\w-]{0,63}$/.test(x)).slice(0, 5);
    if (classes.length) {
      const candidate = el.localName + classes.map(x => "." + CSS.escape(x)).join("");
      if(document.querySelectorAll(candidate).length === 1) return candidate;
    }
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
  const visibleText = (e: Element | null | undefined) =>
    e && visible(e) && !["script","style","template","noscript"].includes(e.localName)
      ? ((e as HTMLElement).innerText || "").trim()
      : "";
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
  const structuralRole = (node: Element) => {
    const role = node.getAttribute("role") || "";
    return /^[a-z]+$/.test(role) ? role : "";
  };
  const structuralTag = (node: Element) => node.localName.includes("-") ? "custom-element" : node.localName;
  const structure = (node: Element) => {
    const ancestors: {tag:string;role:string}[] = [];
    let parent = node.parentElement;
    for(let depth=0;parent && depth<3;depth++,parent=parent.parentElement)
      ancestors.push({tag:structuralTag(parent),role:structuralRole(parent)});
    const attributes = [...new Set([...node.attributes].map(a => {
      const name=a.name.startsWith("data-")?"data-*":a.name.startsWith("on")?"on*":a.name;
      return name+":"+(a.value.trim()?"present":"empty");
    }))].sort();
    return {tag:structuralTag(node),role:structuralRole(node),attributes,
      ...(node.localName==="input" ? {inputType:(node as HTMLInputElement).type} : {}),
      children:[...node.children].slice(0,8).map(child=>({tag:structuralTag(child),role:structuralRole(child)})),ancestors};
  };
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
      ? (el.closest('a[href],button,[role="button"],[role="link"]') as HTMLElement | null)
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
        text: (el.textContent || "").trim().slice(0, 800),
        context: (
          (input && el.parentElement?.querySelectorAll("input,select,textarea").length === 1
            ? visibleText(el.parentElement.querySelector("label:not([for])")) : "") ||
          visibleText(el.closest("figure")) ||
          visibleText(el.previousElementSibling) ||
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
        languageContext: (() => {
          const scope = el.closest('nav,form,[role="navigation"],header,footer,figure,li,article,section') || el.parentElement;
          if (!scope) return "";
          return [...new Set([
            (scope as HTMLElement).innerText || scope.textContent || "",
            ...[...scope.querySelectorAll('[placeholder],[aria-label],[title],[alt]')].flatMap(n => [n.getAttribute('placeholder') || '', n.getAttribute('aria-label') || '', n.getAttribute('title') || '', n.getAttribute('alt') || ''])
          ])].join("\n").slice(0,6000);
        })(),
        lang: el.closest("[lang]")?.getAttribute("lang") || "",
        langIsDocument: !el.closest("[lang]") || el.closest("[lang]") === document.documentElement,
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
        figcaption: visibleText(el.closest("figure")?.querySelector("figcaption")).slice(0, 200),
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
        failedRules: findings ? failed.get(el) || [] : undefined,
        structure: structure(el),
        role: el.getAttribute("role") || "",
        color: s.color,
        background,
        surroundingBackground,
        fontSize: parseFloat(s.fontSize),
        weight: parseInt(s.fontWeight) || 400,
        width: r.width,
        height: r.height,
        activationHandler,
        redundantAlt: image && (el as HTMLElement).tabIndex < 0 && !!el.getAttribute("alt")?.trim() &&
          !!linkText && linkText.toLocaleLowerCase() === el.getAttribute("alt")!.trim().replace(/\s+/g, " ").toLocaleLowerCase(),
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
        hasClickHandler: activationHandler,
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
    documentText: document.body.innerText.slice(0, 20000),
    languageSample: (() => {
      const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT), pieces:string[]=[];
      let node:Node|null;
      while((node=walker.nextNode())) {
        const parent=node.parentElement, text=node.textContent?.trim();
        if(!parent || !text || parent.closest('select,option,script,style,noscript,[hidden],[aria-hidden="true"],[data-lift-l3-ui]')) continue;
        const style=getComputedStyle(parent);
        if(style.visibility==='hidden'||style.display==='none'||!parent.getClientRects().length)continue;
        pieces.push(text);
        if(pieces.join(' ').length>=20000)break;
      }
      return pieces.join(' ').slice(0,20000);
    })(),
    languageHint:
      document
        .querySelector('meta[http-equiv="content-language" i]')
        ?.getAttribute("content") || "",
    title: document.title,
  };

}
