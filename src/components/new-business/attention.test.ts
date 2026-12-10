import { describe, expect, it } from "vitest";
import { ownerEmail } from "./attention";

describe("ownerEmail", () => {
  it("groups the owner's items by kind in one email", () => {
    const e = ownerEmail("Aalap Shah", [
      { kind: "waiting", line: "Massa Pizza Company, quote #536: sent 69 days ago" },
      { kind: "question", line: 'LALA, quote #558: Andreina asked yesterday: "…"' },
      { kind: "waiting", line: "ProCare Health, quote #532: sent 84 days ago" },
    ]);
    expect(e.subject).toBe("New Business: 3 things to check");
    expect(e.body.startsWith("Hi Aalap,")).toBe(true);
    expect(e.body.indexOf("Customer questions")).toBeLessThan(e.body.indexOf("Quotes still waiting"));
    expect(e.body).toContain("- Massa Pizza Company, quote #536");
    expect(e.body).not.toContain("no Quotient quote linked:");
  });
});
