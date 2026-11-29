const pct = (x) => (x === null ? "—" : `${(100 * x).toFixed(1)}%`);
const names = {
  blind: "Screen reader",
  keyboard: "Keyboard",
  tremor: "Motor / tremor",
  "low-vision": "Low vision",
  cognitive: "Cognitive load",
  overall: "Overall (equal need weights)",
};
function el(tag, text) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  return e;
}
export function renderGuardrail(root, r) {
  root.replaceChildren();
  root.append(
    el(
      "p",
      "SIMULATED PANEL · Constrained agents, not human conversion traffic or a compliance test.",
    ),
  );
  if (!r || r.label !== "SIMULATED" || !Array.isArray(r.cards))
    throw new Error("Invalid SIMULATED guardrail report");
  const status = el(
    "h3",
    r.breaches.length ? "GUARDRAIL BREACH" : "No measured breach",
  );
  status.className = r.breaches.length ? "guardrail-breach" : "";
  root.append(status);
  root.append(
    el(
      "p",
      `${r.snapshot.feature.name} · ${r.snapshot.scope.baseUrl} · ${r.createdAt}`,
    ),
  );
  const table = el("table"),
    head = el("tr");
  for (const t of [
    "Need / variant",
    "Completed / measured",
    "Completion",
    `Posterior ${(100 * r.config.credibleMass).toFixed(0)}% credible interval`,
    "P(best)",
    "Decision",
  ])
    head.append(el("th", t));
  const thead = el("thead");
  thead.append(head);
  table.append(thead);
  const body = el("tbody");
  for (const card of r.cards)
    for (const [variant, s] of Object.entries(card.variants)) {
      const row = el("tr");
      const value = r.snapshot.variants.find((v) => v.key === variant)?.value;
      const key =
        variant === "$control"
          ? `Control (${value})`
          : `${value} [option ${variant}]`;
      for (const value of [
        `${names[card.need] ?? card.need} / ${key}`,
        `${s.successes}/${s.n}${s.incomplete ? " · incomplete cohort" : ""}${s.unknown ? ` · ${s.unknown} search outcomes unknown` : ""}${s.replaysExcluded ? ` · ${s.replaysExcluded} deterministic replays excluded` : ""}${s.errors ? ` · ${s.errors} infrastructure errors` : ""}`,
        pct(s.rate),
        `${pct(s.ci[0])} – ${pct(s.ci[1])}${s.sampling ? ` · Wilson 95% seeded sampling: ${pct(s.sampling.ci95[0])} – ${pct(s.sampling.ci95[1])}; ${s.sampling.duplicatesExcluded} duplicates excluded` : ""}`,
        pct(s.probabilityBest),
        card.decision.status === "winner"
          ? `${card.decision.variant === "$control" ? "Control" : card.decision.variant} wins within SIMULATED panel`
          : "Not enough data",
      ])
        row.append(el("td", value));
      body.append(row);
    }
  table.append(body);
  root.append(table);
  root.append(
    el(
      "p",
      "Overall completion and posterior intervals average needs with equal weights; overall completed/measured counts are raw attempt totals, including motor seeds. Seeded sampling intervals describe this simulation only.",
    ),
  );
  if (r.gates) {
    const p = el(
      "p",
      `Automated WCAG gate: ${r.gates.map((g) => `${r.snapshot.variants.find((v) => v.key === g.variant)?.value ?? g.variant}: ${g.passed ? "passed" : g.violations.join(", ")}`).join(" · ")}. Task completion can still fail after a passing automated gate.`,
    );
    root.append(p);
  }
  root.append(el("h3", "Safety proposals · awaiting typed approval"));
  if (!r.breaches.length)
    root.append(
      el(
        "p",
        "No safety proposal from these measurements. Errors and low sample counts still limit conclusions.",
      ),
    );
  const list = el("ul");
  for (const b of r.breaches) {
    const item = el("li");
    item.append(
      el(
        "strong",
        `${names[b.need]}: ${r.snapshot.variants.find((v) => v.key === b.variant)?.value ?? b.variant} — `,
      ),
      document.createTextNode(b.reasons.join("; ") + ". "),
    );
    item.append(
      document.createTextNode(
        b.fallback
          ? `Propose serving ${b.fallback === "$control" ? "Control" : b.fallback} to lift_need=${{ blind: "screen_reader", keyboard: "keyboard", tremor: "motor", "low-vision": "low_vision", cognitive: "cognitive" }[b.need]}. Best observed safety fallback; not a proven winner.`
          : "No accessible fallback measured. Hold the variant and investigate.",
      ),
    );
    if (b.variant !== "$control")
      item.append(
        document.createTextNode(
          " Alternative: hold its global rollout (weight 0).",
        ),
      );
    list.append(item);
  }
  root.append(list);
  root.append(
    el(
      "p",
      "No changes are applied from this dashboard. Review the generated proposal JSON, then use guardrail --apply FILE --approve HASH and type APPROVE HASH in your terminal. Every write is audited. Rescan after each write.",
    ),
  );
  const details = el("details");
  details.append(el("summary", "Method and limitations"));
  const limits = el("ul");
  for (const l of r.limitations) limits.append(el("li", l));
  details.append(limits);
  root.append(details);
}
const root = document.querySelector("#guardrail-scorecard");
if (root)
  fetch("guardrail.json", { cache: "no-store" })
    .then((r) => {
      if (!r.ok) throw new Error("No report");
      return r.json();
    })
    .then((r) => renderGuardrail(root, r))
    .catch(() => {
      root.textContent =
        "No guardrail report loaded. Run npm run guardrail with --dashboard, or open the guardrail page to load a report file.";
    });
const input = document.querySelector("#guardrail-file");
if (input)
  input.addEventListener("change", async () => {
    try {
      renderGuardrail(root, JSON.parse(await input.files[0].text()));
    } catch {
      root.textContent = "Could not read a SIMULATED guardrail report.";
    }
  });
