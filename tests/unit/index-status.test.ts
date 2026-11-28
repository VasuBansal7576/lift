import { expect, it } from "vitest";
import { renderIndex } from "../../fixer/reach/index.ts";
it("labels blocked candidates as not served while retaining their raw local measurements", () => {
  const html=renderIndex([{url:"https://example.org",status:"scanned",before:4,after:9,barriers:{},report:"one/report.html",at:"2026-11-29",gate:{passed:false,reasons:["new finding"]}}]);
  expect(html).toContain("4 → blocked — not served");
  expect(html).toContain("Candidate findings: 4 → 9");
  expect(html).toContain("original retained");
});
