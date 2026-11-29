import {
  ERROR_TEXT,
  LIMITS,
  QUICK_QUESTIONS,
  fitWithin,
  formatAnswer,
  displayText,
  isHttpUrl,
  normaliseQuestion,
  type AskRequest,
  type AskResult,
} from "./ask-core.ts";
import { openDialog, type DialogShell } from "./ui-dialog.ts";

export interface AskImageDeps {
  doc: Document;
  /** Sends one request to the packaged service worker and resolves with its result. */
  send(request: AskRequest): Promise<AskResult>;
  /** Speaks the text. Returns false when speech is unavailable; the live region still announces. */
  speak(text: string): boolean;
}

/** The image the user means: the focused image, else the image under the pointer. */
export function findImageTarget(doc: Document): HTMLImageElement | null {
  const active = doc.activeElement;
  if (active instanceof HTMLImageElement) return active;
  // Focus on a link or button that wraps an image counts as focusing that image.
  if (active instanceof HTMLElement && active.matches("a,button,[role=button],[role=link]")) {
    const inner = active.querySelector("img");
    if (inner) return inner;
  }
  const hovered = [...doc.querySelectorAll<HTMLImageElement>("img")].filter((img) => {
    try {
      return img.matches(":hover");
    } catch {
      return false;
    }
  });
  return hovered[hovered.length - 1] ?? null;
}

export function describeImage(img: HTMLImageElement): string {
  const alt = img.getAttribute("alt")?.trim();
  return alt ? `Image: ${alt.slice(0, 160)}` : "Image without alt text.";
}

export type CapturedImage =
  | { imageDataUrl: string }
  | { imageUrl: string }
  | { error: string };

/**
 * Pixels for the model. Same-origin and data/blob images are drawn to a canvas, downscaled and
 * JPEG-encoded here. Cross-origin images taint the canvas, so their URL goes to the extension,
 * which fetches them with its own bounded request.
 */
export function captureImage(img: HTMLImageElement, doc: Document): CapturedImage {
  if (!img.complete || img.naturalWidth === 0)
    return { error: "This image has not finished loading. Try again in a moment." };
  const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, LIMITS.maxSide);
  try {
    const canvas = doc.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no 2d context");
    context.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    if (dataUrl.length > LIMITS.maxDataUrlChars) return { error: ERROR_TEXT["image-too-large"] };
    return { imageDataUrl: dataUrl };
  } catch {
    // Tainted canvas (cross-origin without CORS): hand the URL to the extension instead.
  }
  const src = img.currentSrc || img.src;
  if (isHttpUrl(src)) return { imageUrl: src };
  return { error: ERROR_TEXT["image-unavailable"] };
}

/**
 * Opens the "Ask this image" dialog for the current target. Returns null when a dialog is
 * already open, so repeated shortcuts are harmless.
 */
export function openAskImage(deps: AskImageDeps): DialogShell | null {
  const { doc } = deps;
  const target = findImageTarget(doc);
  return openDialog(doc, {
    id: "lift-passport-ask-image",
    title: "Ask about this image",
    build(body, shell) {
      if (!target) {
        const message = doc.createElement("p");
        message.textContent =
          "No image is focused or under the pointer. Focus an image, or hover over it, then press Alt+I again.";
        body.append(message, actions(doc, shell));
        return;
      }
      const img: HTMLImageElement = target;

      const description = doc.createElement("p");
      description.className = "muted";
      description.textContent = describeImage(img);
      body.append(description);

      const form = doc.createElement("form");
      form.setAttribute("aria-label", "Ask about this image");
      const label = doc.createElement("label");
      const inputId = "lift-ask-question";
      label.htmlFor = inputId;
      label.textContent = "Your question about this image";
      const input = doc.createElement("input");
      input.type = "text";
      input.id = inputId;
      input.autocomplete = "off";
      input.maxLength = LIMITS.maxQuestionChars;
      input.setAttribute("aria-describedby", "lift-ask-hint");
      const hint = doc.createElement("p");
      hint.id = "lift-ask-hint";
      hint.className = "muted";
      hint.textContent = "Type a question, or choose a quick question below.";

      const quick = doc.createElement("div");
      quick.className = "row";
      quick.setAttribute("role", "group");
      quick.setAttribute("aria-label", "Quick questions");
      for (const q of QUICK_QUESTIONS) {
        const b = doc.createElement("button");
        b.type = "button";
        b.className = "secondary";
        b.textContent = q.label;
        b.addEventListener("click", () => {
          input.value = q.label;
          void ask(q.label);
        });
        quick.append(b);
      }

      const live = doc.createElement("div");
      live.className = "live";
      live.setAttribute("role", "status");
      live.setAttribute("aria-live", "polite");
      live.setAttribute("aria-atomic", "true");

      const submit = doc.createElement("button");
      submit.type = "submit";
      submit.textContent = "Ask";
      const row = doc.createElement("div");
      row.className = "row";
      row.append(submit);

      form.append(label, input, hint, row, quick);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        void ask(input.value);
      });

      async function ask(raw: string) {
        const question = normaliseQuestion(raw);
        if (!question) {
          live.textContent = "Type a question first.";
          return;
        }
        if (!img.isConnected) {
          live.textContent = "The image is no longer on the page.";
          return;
        }
        live.textContent = "Looking at the image. This can take a while on this computer.";
        const captured = captureImage(img, doc);
        if ("error" in captured) {
          live.textContent = captured.error;
          return;
        }
        const request: AskRequest =
          "imageDataUrl" in captured
            ? { type: "lift-passport-ask-image", question, imageDataUrl: captured.imageDataUrl }
            : { type: "lift-passport-ask-image", question, imageUrl: captured.imageUrl };
        const result = await deps.send(request);
        if (!shell.host.isConnected) return;
        // Each line is its own paragraph inside the live region. The AI line is always first.
        const lines: string[] = [];
        if (result.ok) {
          lines.push(displayText(result));
          if (result.pixelCheck) lines.push(result.pixelCheck);
          if (result.caution) lines.push(result.caution);
        } else {
          lines.push(result.error);
          if (result.pixelCheck) lines.push(result.pixelCheck);
        }
        live.replaceChildren(
          ...lines.map((text) => {
            const p = doc.createElement("p");
            p.textContent = text;
            return p;
          }),
        );
        if (result.ok) deps.speak(lines.join(" "));
      }

      body.append(form, live, actions(doc, shell));
      input.focus({ preventScroll: true });
    },
  });
}

function actions(doc: Document, shell: DialogShell) {
  const row = doc.createElement("div");
  row.className = "row";
  const close = doc.createElement("button");
  close.type = "button";
  close.className = "secondary";
  close.textContent = "Close";
  close.addEventListener("click", () => shell.close());
  row.append(close);
  return row;
}
