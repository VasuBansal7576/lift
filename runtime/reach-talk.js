/** Speech stays behind an explicit click. Browser recognition may use the browser vendor's service. */
export function mountTalk(send, doc = document) {
  const make = (tag, text) => {
    const e = doc.createElement(tag);
    e.textContent = text;
    return e;
  };
  const panel = make("section", "");
  panel.setAttribute("aria-label", "Talk to buy");
  panel.append(make("h2", "Talk to buy · local demo"));
  panel.append(
    make(
      "p",
      "Say “find a jacket”, “add to cart”, “read the total”, or “go to checkout”. Say “confirm” before checkout. No real orders. Microphone is opt-in; browser speech recognition may use an online service.",
    ),
  );
  const label = make("label", "Command (typed fallback) "),
    input = doc.createElement("input");
  input.setAttribute("aria-label", "Voice command");
  label.append(input);
  panel.append(label);
  const status = make("p", "Ready.");
  status.setAttribute("role", "status");
  status.setAttribute("aria-label", "Voice result");
  let active = false;
  const execute = async (text) => {
    if (active) return;
    active = true;
    try {
      const result = await send(text);
      status.textContent = result;
      if (doc.defaultView.speechSynthesis) {
        doc.defaultView.speechSynthesis.cancel();
        doc.defaultView.speechSynthesis.speak(
          new doc.defaultView.SpeechSynthesisUtterance(result),
        );
      }
    } catch {
      status.textContent = "Voice agent unavailable. No action taken.";
    } finally {
      active = false;
    }
  };
  const run = make("button", "Run command");
  run.type = "button";
  run.onclick = () => execute(input.value);
  panel.append(run);
  const listen = make("button", "Start microphone");
  listen.type = "button";
  const Speech =
    doc.defaultView.SpeechRecognition ||
    doc.defaultView.webkitSpeechRecognition;
  let recognition;
  if (Speech) {
    recognition = new Speech();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (e) => {
      input.value = e.results[0][0].transcript;
      execute(input.value);
    };
    recognition.onerror = () =>
      (status.textContent = "Microphone unavailable. Use the typed command.");
    listen.onclick = () => {
      recognition.start();
      status.textContent = "Listening…";
    };
  } else {
    listen.disabled = true;
    listen.textContent = "Microphone unavailable in this browser";
  }
  panel.append(listen, status);
  doc.body.append(panel);
  return () => {
    recognition?.abort();
    doc.defaultView.speechSynthesis?.cancel();
    panel.remove();
  };
}
