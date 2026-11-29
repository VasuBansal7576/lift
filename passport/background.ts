import {
  ANSWER_OPTIONS,
  AskError,
  type AskRequest,
  ERROR_TEXT,
  LIMITS,
  LOOPBACK_ENDPOINT,
  fitWithin,
} from "./ask-core.ts";
import { createAskListener, fetchImageBlob, type AskDeps } from "./ask-background.ts";
import type { RGBA } from "./colour-measure.ts";
declare const chrome: any;

/** Decode, downscale and JPEG-encode in the service worker (OffscreenCanvas). */
async function toJpegBase64(source: Blob): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source);
  } catch {
    throw new AskError("image-unavailable", ERROR_TEXT["image-unavailable"]);
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height, LIMITS.maxSide);
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new AskError("bad-request", ERROR_TEXT["bad-request"]);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const jpeg = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Only the fixed loopback endpoint is ever contacted. Errors are plain and specific. */
async function generate(body: { model: string; prompt: string; images: string[] }) {
  let response: Response;
  try {
    response = await fetch(LOOPBACK_ENDPOINT, {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, stream: false, keep_alive: "5m", options: ANSWER_OPTIONS }),
      signal: AbortSignal.timeout(LIMITS.askTimeoutMs),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError")
      throw new AskError("timeout", ERROR_TEXT.timeout);
    throw new AskError("server-down", ERROR_TEXT["server-down"]);
  }
  if (!response.ok)
    throw new AskError("bad-response", `${ERROR_TEXT["bad-response"]} (HTTP ${response.status})`);
  const data = (await response.json().catch(() => null)) as { response?: unknown } | null;
  if (!data || typeof data.response !== "string")
    throw new AskError("bad-response", `${ERROR_TEXT["bad-response"]} (no response field)`);
  return data.response;
}

/** Pixels at most 96 px on the long side, read from the decoded image (works for cross-origin too). */
async function loadPixels(request: AskRequest): Promise<RGBA> {
  let source: Blob;
  if ("imageDataUrl" in request) {
    const bytes = Uint8Array.from(atob(request.imageDataUrl.split(",")[1]), (c) => c.charCodeAt(0));
    source = new Blob([bytes], { type: request.imageDataUrl.slice(5, request.imageDataUrl.indexOf(";")) });
  } else {
    source = await fetchImageBlob(request.imageUrl);
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source);
  } catch {
    throw new AskError("image-unavailable", ERROR_TEXT["image-unavailable"]);
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height, 96);
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new AskError("bad-request", ERROR_TEXT["bad-request"]);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const data = context.getImageData(0, 0, width, height).data;
  return { data, width, height };
}

const deps: AskDeps = {
  fetchImage: (url) => fetchImageBlob(url),
  toJpegBase64,
  generate,
  loadPixels,
};

chrome.runtime.onMessage.addListener(createAskListener(() => deps, chrome.runtime.id));

// Browser-level shortcuts (Alt+I, Alt+L) are forwarded to the active tab's content script.
// The content script also listens to keydown, and both paths are idempotent.
chrome.commands?.onCommand.addListener(async (command: string) => {
  if (command !== "ask-image" && command !== "quick-panel") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id)
    chrome.tabs.sendMessage(tab.id, { type: "lift-passport-command", command }).catch(() => {});
});

// Passport probe: fixed packaged code in the page's MAIN world. No network, no history.
chrome.runtime.onMessage.addListener((request: any, sender: any, reply: any) => {
  if (
    request.type !== "lift-passport-probe" ||
    !sender.tab?.id ||
    sender.id !== chrome.runtime.id
  )
    return;
  chrome.scripting
    .executeScript({
      target: { tabId: sender.tab.id, frameIds: [sender.frameId] },
      world: "MAIN",
      func: () => {
        const script = document.createElement("script");
        script.textContent =
          'document.currentScript.dataset.liftCspAllowed="yes";';
        document.head.append(script);
        const allowed = script.dataset.liftCspAllowed === "yes";
        script.remove();
        return allowed;
      },
    })
    .then((results: any[]) => reply({ allowed: results[0]?.result === true }))
    .catch(() => reply({ allowed: false }));
  return true;
});
