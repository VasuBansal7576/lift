import { defaults, preferences } from "./preferences.ts";
declare const chrome: any;
const form = document.getElementById("preferences") as HTMLFormElement;
const status = document.getElementById("status")!;
function display(raw: unknown) {
  const p = preferences(raw);
  for (const [k, v] of Object.entries(p)) {
    const e = form.elements.namedItem(k) as HTMLInputElement;
    if (typeof v === "boolean") e.checked = v;
    else e.value = v;
  }
}
chrome.storage.local.get("preferences").then((r: any) => {
  display(r.preferences);
  status.textContent = "Saved only on this device.";
});
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(
    [...form.elements]
      .filter((e) => (e as HTMLInputElement).name)
      .map((el) => {
        const e = el as HTMLInputElement;
        return [e.name, e.type === "checkbox" ? e.checked : e.value];
      }),
  );
  await chrome.storage.local.set({ preferences: preferences(raw) });
  status.textContent = "Saved on this device. Refresh open pages to apply.";
});
document.getElementById("reset")!.addEventListener("click", async () => {
  await chrome.storage.local.remove("preferences");
  display(defaults);
  status.textContent =
    "Preferences reset. Refresh open pages to restore the original view.";
});
chrome.tabs.query({ currentWindow: true }).then(async (tabs: any[]) => {
  // Also support opening the popup document as a diagnostic tab: inspect the
  // most recently used HTTP(S) page, without storing its URL or title.
  const tab = tabs
    .filter((t) => /^https?:/.test(t.url || ""))
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) ||
        (b.lastAccessed || 0) - (a.lastAccessed || 0),
    )[0];
  if (!tab?.id) return;
  try {
    const r = await chrome.tabs.sendMessage(tab.id, {
      type: "lift-passport-status",
    });
    document.getElementById("site-status")!.textContent = r.message;
  } catch {
    /* Chrome restricted pages cannot receive content scripts. */
  }
});
