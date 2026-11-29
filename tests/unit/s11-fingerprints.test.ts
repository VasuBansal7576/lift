import { describe, it, expect } from "vitest";
import {
  fingerprint,
  matchFingerprints,
  learnFingerprints,
  instantiateFingerprints,
  type FingerprintLibrary,
} from "../../fixer/fingerprints.ts";
import { loadConfig } from "../../fixer/config.ts";
import type { ElementEvidence, ScanSnapshot } from "../../fixer/types.ts";
const element = (selector: string, title: string) =>
  ({
    selector,
    tag: "button",
    title,
    id: "",
    text: "",
    context: "",
    placeholder: "",
    lang: "",
    alt: null,
    image: false,
    input: false,
    named: false,
    role: "",
    color: "#111",
    background: "#fff",
    fontSize: 16,
    weight: 400,
    width: 60,
    height: 44,
    clickable: true,
    tabIndex: 0,
    failedRules: ["button-name"],
    structure: {
      tag: "button",
      role: "",
      attributes: ["title:present"],
      children: [],
      ancestors: [
        { tag: "form", role: "" },
        { tag: "main", role: "" },
        { tag: "body", role: "" },
      ],
    },
  }) as ElementEvidence;
const source = element("#old", "Join updates"),
  fresh = element(".different-class", "Reserve a seat");
const evidence = (e: ElementEvidence) => [
  {
    selector: e.selector,
    attribute: "aria-label",
    value: e.title,
    source: "author title",
    review: false,
  },
];
const op = (e: ElementEvidence) => ({
  op: "setAttribute" as const,
  selector: e.selector,
  name: "aria-label",
  value: e.title,
});
const before = { elements: [source] },
  after = { elements: [{ ...source, failedRules: [] }] };
const input = {
  url: "https://training.invalid/",
  spec: { id: "gated", version: 0 as const, ops: [op(source)] },
  before,
  after,
  evidence: evidence(source),
  config: loadConfig(),
  gatePassed: true,
};
describe("structural template library", () => {
  it("does not fingerprint hostnames, ids, class literals, or page text", () => {
    expect(fingerprint(source, "button-name")).toBe(
      fingerprint(fresh, "button-name"),
    );
    const wrapped = {
      ...fresh,
      structure: {
        ...fresh.structure!,
        attributes: [
          "class:present",
          "id:present",
          "style:present",
          "title:present",
        ],
        ancestors: [{ tag: "section", role: "" }],
      },
    };
    expect(fingerprint(wrapped, "button-name")).toBe(
      fingerprint(source, "button-name"),
    );
    expect(fingerprint(source, "label")).not.toBe(
      fingerprint(source, "button-name"),
    );
    expect(
      fingerprint(
        { ...fresh, structure: { ...fresh.structure!, tag: "input" } },
        "button-name",
      ),
    ).not.toBe(fingerprint(source, "button-name"));
  });
  it("learns only resolved repairs that passed this site gate", () => {
    const empty: FingerprintLibrary = { version: 1, entries: [] };
    expect(
      learnFingerprints({ ...input, gatePassed: false }, empty).entries,
    ).toHaveLength(0);
    expect(
      learnFingerprints({ ...input, after: before }, empty).entries,
    ).toHaveLength(0);
    expect(learnFingerprints(input, empty).entries).toHaveLength(1);
  });
  it("rebinds values and selectors from fresh evidence rather than transferring names", () => {
    const library = learnFingerprints(input, { version: 1, entries: [] });
    const serialized = JSON.stringify(library);
    expect(serialized).not.toContain("Join updates");
    expect(serialized).not.toContain("#old");
    const match = matchFingerprints(
      { elements: [fresh] } as ScanSnapshot,
      [op(fresh)],
      evidence(fresh),
      library,
      "https://unseen.invalid",
    );
    expect(match.hits).toBe(1);
    expect(match.crossOriginHits).toBe(1);
    expect(match.matchedOps[0]).toEqual(op(fresh));

    const rebound = instantiateFingerprints(
      { elements: [fresh] } as ScanSnapshot,
      loadConfig(),
      library,
      "https://unseen.invalid",
    );
    expect(rebound.ops).toEqual([op(fresh)]);
    expect(rebound.evidence[0].value).toBe("Reserve a seat");
    expect(rebound.satisfied.has(".different-class|aria-label")).toBe(true);
  });
  it("will not reuse a photo description or an unverified filename on structural similarity", () => {
    const image = { ...source, tag: "img", failedRules: ["image-alt"] };
    const p = {
      op: "setAttribute" as const,
      selector: source.selector,
      name: "alt",
      value: "A blue shoe",
    };
    for (const label of [
      "model (local): moondream",
      "image filename (unverified; owner review required)",
    ]) {
      const learned = learnFingerprints(
        {
          ...input,
          before: { elements: [image] },
          after: { elements: [{ ...image, failedRules: [] }] },
          spec: { ...input.spec, ops: [p] },
          evidence: [
            {
              ...evidence(source)[0],
              attribute: "alt",
              value: p.value,
              source: label,
            },
          ],
        },
        { version: 1, entries: [] },
      );
      expect(learned.entries).toHaveLength(0);
    }
  });
});
