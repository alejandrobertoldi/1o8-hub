import { describe, expect, it } from "vitest";
import { conceptKey, normalizeSplits, quoteNumberFromText, scopeFees, splitsTotal, textHash, webhookQuoteText, type ConceptRule, type ScopeConcept } from "./quote-scope";

const rule = (label: string, splits: Record<string, number>): [string, ConceptRule] => [conceptKey(label), { key: conceptKey(label), label, splits, source: "manual" }];

// Merkato by Marcus #552, as Claude should read it.
const c = (concept: string, amount: number, billing: ScopeConcept["billing"], period: string): ScopeConcept => ({ concept, amount, billing, period });
const merkato = {
  termMonths: 12,
  quoteTotal: 105_001,
  concepts: [
    c("launch strategy + setup", 5000, "one_time", "December 2026"),
    c("email + sms", 2000, "recurring", "December 2026"),
    c("media + retail management", 12000, "recurring", "Q1 2027"),
    c("seo + ai search", 3000, "recurring", "Q1 2027"),
    c("creative strategy", 2000, "recurring", "Q1 2027"),
    c("email + sms", 1000, "recurring", "Q1 2027"),
    c("national rollout setup", 10000, "one_time", "Q2 2027"),
    c("media + retail management", 16000, "recurring", "Q2 2027"),
    c("seo + ai search", 4000, "recurring", "Q2 2027"),
    c("creative strategy", 2000, "recurring", "Q2 2027"),
    c("email + sms", 2000, "recurring", "Q2 2027"),
    c("media + retail management", 22000, "recurring", "Q3 2027"),
    c("email + sms", 3000, "recurring", "Q3 2027"),
    c("seo + ai search", 3000, "recurring", "Q3 2027"),
    c("media + retail management", 12000, "recurring", "Q4 2027"),
    c("email + sms", 3000, "recurring", "Q4 2027"),
    c("seo + ai search", 3000, "recurring", "Q4 2027"),
  ],
};
const rules = new Map([
  rule("Media & Retail Management", { "Paid Media": 50, "Retail Media": 50 }),
  rule("SEO + AI search", { SEO: 100 }),
  rule("email + SMS", { Email: 100 }),
  rule("creative strategy", { "Creative Dev": 100 }),
  rule("launch strategy + setup", { Strategy: 100 }),
]);

describe("conceptKey", () => {
  it("treats & / and / + and spacing alike", () => {
    expect(conceptKey("Media & Retail  Management")).toBe("media + retail management");
    expect(conceptKey("media and retail management")).toBe("media + retail management");
    expect(conceptKey("Email+SMS")).toBe("email + sms");
  });
});

describe("normalizeSplits", () => {
  it("drops unknown lines and scales to 100", () => {
    expect(normalizeSplits([{ service: "Paid Media", pct: 1 }, { service: "Retail Media", pct: 1 }, { service: "Nope", pct: 5 }])).toEqual({
      "Paid Media": 50,
      "Retail Media": 50,
    });
    expect(normalizeSplits({ SEO: 0 })).toBeNull();
  });
});

describe("scopeFees (Merkato #552)", () => {
  const r = scopeFees(merkato, rules);
  it("adds up to the quote and checks it", () => {
    expect(r.check).toEqual({ read: 105_000, quoteTotal: 105_001, ok: true });
  });
  it("spreads recurring money over the term and keeps setup one-time", () => {
    expect(r.fees["Paid Media"]).toEqual({ monthly: 2583.33, oneTime: null });
    expect(r.fees["Retail Media"]).toEqual({ monthly: 2583.33, oneTime: null });
    expect(r.fees.SEO).toEqual({ monthly: 1083.33, oneTime: null });
    expect(r.fees.Email).toEqual({ monthly: 916.67, oneTime: null });
    expect(r.fees["Creative Dev"]).toEqual({ monthly: 333.33, oneTime: null });
    expect(r.fees.Strategy).toEqual({ monthly: null, oneTime: 5000 });
    expect(r.monthly).toBe(7500);
    expect(r.oneTime).toBe(15_000);
  });
  it("leaves concepts with no rule unassigned", () => {
    expect(r.unassigned).toEqual([{ concept: "national rollout setup", amount: 10_000 }]);
  });
});

describe("webhookQuoteText", () => {
  it("writes the items with their descriptions, or null with none", () => {
    const t = webhookQuoteText({
      quote_number: 552,
      title: "Launch Plan",
      selected_items: [{ heading: "Q1 2027", description: "Fee: $6,000 per month (media $4,000)", unit_price: 6000, quantity: 3, item_total: 18000 }],
    })!;
    expect(t).toContain("ITEM: Q1 2027");
    expect(t).toContain("Fee: $6,000 per month (media $4,000)");
    expect(t).toContain("Price: 6000 x 3 = 18000");
    expect(webhookQuoteText({ selected_items: [] })).toBeNull();
    expect(textHash("a")).not.toBe(textHash("b"));
  });
});

describe("quoteNumberFromText", () => {
  it("reads the number from a Quotient PDF header", () => {
    expect(quoteNumberFromText("FOR\nMassa Pizza Company\nQUOTE NUMBER\n536\nDATE\nOctober 2, 2026")).toBe("536");
    expect(quoteNumberFromText("Quote #552: Merkato")).toBe("552");
    expect(quoteNumberFromText("No number here")).toBeNull();
  });
});

describe("renamed service lines", () => {
  it("maps Creative Dev and Affiliate to their new lines", () => {
    expect(normalizeSplits({ "Creative Dev": 50, Affiliate: 25, "Organic Social": 25 })).toEqual({ Creative: 50, "Organic Social": 50 });
  });
});

describe("splitsTotal", () => {
  it("adds the positive shares as typed", () => {
    expect(splitsTotal({ "Web Dev": "85", "Paid Media": 100, SEO: "", Email: -5 })).toBe(185);
    expect(splitsTotal({ "Paid Media": 33.33, SEO: 33.33, Email: 33.34 })).toBeCloseTo(100);
  });
});
