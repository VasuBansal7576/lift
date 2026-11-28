// No browsing history, external messaging or network. Probe runs fixed packaged code in MAIN world.
chrome.runtime.onInstalled.addListener(() => {});
chrome.runtime.onMessage.addListener((request, sender, reply) => {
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
    .then((results) => reply({ allowed: results[0]?.result === true }))
    .catch(() => reply({ allowed: false }));
  return true;
});
