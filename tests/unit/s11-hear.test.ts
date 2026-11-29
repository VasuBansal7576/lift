import { describe, it, expect } from "vitest";
import { treeTranscript, pcmWaveform, type AxNode } from "../../fixer/hear.ts";
import { profile, timed } from "../../fixer/profile.ts";
const node = (
  id: string,
  role: string,
  name: string,
  childIds: string[] = [],
): AxNode => ({
  nodeId: id,
  role: { value: role },
  name: { value: name },
  childIds,
});
describe("real AX tree reading", () => {
  it("uses child reading order rather than CDP breadth-first ordering and suppresses duplicate text", () => {
    const nodes = [
      node("root", "RootWebArea", "Page", ["h", "group", "b"]),
      node("b", "button", "Buy", ["bt"]),
      node("group", "generic", "", ["l"]),
      node("h", "heading", "Products", ["ht"]),
      node("bt", "StaticText", "Buy"),
      node("ht", "StaticText", "Products"),
      node("l", "link", "Shipping"),
    ];
    expect(treeTranscript(nodes)).toBe(
      "Products, heading; Shipping, link; Buy, button",
    );
  });
  it("keeps real unnamed roles, ignores hidden content, never invents a label", () => {
    const nodes = [
      node("r", "RootWebArea", "", ["a", "b", "c"]),
      node("a", "button", ""),
      { ...node("b", "button", "Hidden"), ignored: true },
      node("c", "textbox", "Your email"),
    ];
    expect(treeTranscript(nodes)).toBe("button; Your email, textbox");
  });
  it("bounds speech on node boundaries and escapes no names into narration instructions", () => {
    expect(
      treeTranscript(
        [
          node("r", "RootWebArea", "", ["a", "b"]),
          node("a", "link", "A long name"),
          node("b", "button", "Next"),
        ],
        4,
      ),
    ).toBe("A long name, link");
  });
  it("does not loop on malformed repeated child references", () => {
    expect(
      treeTranscript([
        node("r", "generic", "", ["b"]),
        node("b", "button", "Next", ["b"]),
      ]),
    ).toBe("Next, button");
  });
  it("derives actual waveform amplitude from signed PCM", () => {
    const pcm = Buffer.alloc(8);
    [-32768, 0, 16384, 0].forEach((n, i) => pcm.writeInt16LE(n, i * 2));
    expect(pcmWaveform(pcm, 2)).toEqual([1, 0.5]);
  });
});
describe("pipeline profiling", () => {
  it("counts stages and keeps independently concurrent reports isolated", async () => {
    const [a, b] = await Promise.all([
      profile(() => timed("navigation", async () => 42)),
      profile(() => timed("axe", async () => 24)),
    ]);
    expect(a.value).toBe(42);
    expect(a.data.calls).toEqual({ navigation: 1 });
    expect(b.data.calls).toEqual({ axe: 1 });
    expect(a.data.totalMs).toBeGreaterThanOrEqual(a.data.stagesMs.navigation);
  });
});

import { improveContrast } from "../../fixer/rules.ts";
import { cssColorToRgb, contrastRatio } from "../../runtime/css-typed.js";
it("binary contrast search chooses the same nearest integer-step colour as exhaustive search", () => {
  const palette = [
    "#000000",
    "#ffffff",
    "#aaaaaa",
    "#cc99cc",
    "#123456",
    "#e5a900",
    "#7f807e",
    "#19cf78",
    "#9a0234",
  ];
  for (const fg of palette)
    for (const bg of palette)
      for (const ratio of [4.5, 4.6, 7]) {
        const f = cssColorToRgb(fg)!,
          b = cssColorToRgb(bg)!,
          options: { rgb: number[]; distance: number }[] = [];
        if (contrastRatio(f, b) < ratio)
          for (const end of [0, 255])
            for (let step = 1; step <= 100; step++) {
              const rgb = f.map((x) =>
                Math.round(x + ((end - x) * step) / 100),
              );
              if (contrastRatio(rgb, b) >= ratio) {
                options.push({
                  rgb,
                  distance: rgb.reduce((n, x, i) => n + (x - f[i]) ** 2, 0),
                });
                break;
              }
            }
        const best = options.sort((a, b) => a.distance - b.distance)[0];
        expect(improveContrast(fg, bg, ratio)).toBe(
          best
            ? "#" +
                best.rgb.map((n) => n.toString(16).padStart(2, "0")).join("")
            : null,
        );
      }
});
