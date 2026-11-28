import type { Page } from "@playwright/test";
/** This agent reads Chromium's accessibility tree. Actions use role/name locators only.
 * No DOM selectors, CSS classes, coordinates, product identifiers or hidden page state. */
export class TalkAgent {
  private pending: string | null = null;
  constructor(private page: Page) {}
  async command(input: string): Promise<string> {
    if (!["127.0.0.1", "localhost"].includes(new URL(this.page.url()).hostname))
      throw Error("Talk-to-buy is restricted to the local demo shop");
    const text = input.trim().toLowerCase();
    const client = await this.page.context().newCDPSession(this.page);
    let nodes: any[];
    try {
      nodes = (await client.send("Accessibility.getFullAXTree")).nodes.filter(
        (n: any) => !n.ignored,
      );
    } finally {
      await client.detach();
    }
    const candidates = (role: string, name: RegExp) =>
      nodes.filter(
        (n) =>
          n.role?.value === role &&
          name.test(
            (n.name?.value || "").replace(/[^\p{L}\p{N}\s]/gu, "").trim(),
          ),
      );
    const click = async (name: RegExp) => {
      const matches = candidates("button", name);
      if (matches.length !== 1)
        return "Cannot find one uniquely named button in the accessibility tree. No action taken.";
      const locator = this.page.getByRole("button", {
        name: matches[0].name.value,
        exact: true,
      });
      if (
        (await locator.count()) !== 1 ||
        !(await locator.isVisible()) ||
        !(await locator.isEnabled())
      )
        return "That named action is unavailable. No action taken.";
      await locator.click();
      return "Done: " + matches[0].name.value;
    };
    if (text === "cancel") {
      this.pending = null;
      return "Cancelled.";
    }
    if (text === "confirm") {
      if (this.pending !== "checkout") return "Nothing to confirm.";
      this.pending = null;
      return click(/^(go to )?checkout$/i);
    }
    // Any command besides confirm cancels prior intent; accidental later “confirm” cannot act.
    this.pending = null;
    const find = /^find (?:a |an )?(.+)$/.exec(text);
    if (find) {
      const escaped = find[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const headings = candidates(
        "heading",
        new RegExp("\\b" + escaped + "\\b", "i"),
      );
      return headings.length
        ? "Found: " + headings.map((n) => n.name.value).join("; ")
        : "No matching product heading in the accessibility tree.";
    }
    if (text === "add to cart") return click(/^add (?:.+ )?to cart$/i);
    if (text === "go to checkout") {
      if (candidates("button", /^(go to )?checkout$/i).length !== 1)
        return "Checkout button is not accessible. No action taken.";
      this.pending = "checkout";
      return "Confirm before I go to checkout. Say confirm or cancel. This local demo cannot place a real order.";
    }
    if (text === "read the total") {
      const totals = nodes.filter(
        (n) =>
          ["status", "StaticText"].includes(n.role?.value) &&
          /^(?:cart )?total\s*[:₹]/i.test(n.name?.value || ""),
      );
      return (
        [...new Set(totals.map((n) => n.name.value))].join("; ") ||
        "No readable cart total in the accessibility tree."
      );
    }
    return "Try: find a jacket; add to cart; read the total; go to checkout. Checkout requires confirm.";
  }
}
