import { describe, expect, it } from "vitest";
import {
  NOT_A_SERVICE,
  feesFromItems,
  guessService,
  isItemsExport,
  itemAmounts,
  itemKey,
  itemTotals,
  itemsFromWebhook,
  parseItemsExport,
  pickValueQuote,
} from "./quote-items";

describe("itemAmounts", () => {
  it("one-off vs repeating, per period turned monthly", () => {
    expect(itemAmounts(1200, "")).toEqual({ monthly: 0, oneTime: 1200 });
    expect(itemAmounts(3000, "Month, 1")).toEqual({ monthly: 3000, oneTime: 0 });
    expect(itemAmounts(9000, "Month, 3, 12")).toEqual({ monthly: 3000, oneTime: 0 });
    expect(itemAmounts(12000, "Year, 1")).toEqual({ monthly: 1000, oneTime: 0 });
  });
});

describe("itemsFromWebhook", () => {
  it("reads selected_items (quantity 0 keeps item_total)", () => {
    const items = itemsFromWebhook([
      { item_code: "EM-RET", heading: "Email Marketing Retainer", sales_category: "Sales", subscription: "Month, 1", unit_price: 4000, quantity: 0, item_total: 4000 },
      { heading: "Klaviyo Setup", subscription: "", unit_price: "2,500.00", quantity: 1, item_total: "2,500.00" },
    ]);
    expect(items.map((i) => [i.code, i.title, i.monthly, i.oneTime])).toEqual([
      ["EM-RET", "Email Marketing Retainer", 4000, 0],
      [null, "Klaviyo Setup", 0, 2500],
    ]);
    expect(itemTotals(items)).toEqual({ monthly: 4000, oneTime: 2500 });
  });
});

describe("Quotes with Price Items export", () => {
  const csv = [
    "Quote number,Item code,Item title,Cost price,Unit price,Quantity,Discount,Item total,Sales category,Tax rate,Subscription,Editable quantity,Optional",
    "554,PM-01,Paid Media Management,0,3000,1,0,3000,Sales,,\"Month, 1\",,",
    "554,,Shopify Theme Build,0,12000,1,0,\"12,000.00\",Sales,,,,",
    "555,SEO-1,SEO Retainer,0,1500,1,0,1500,Sales,,\"Month, 1\",,",
  ].join("\n");
  it("is told apart from the Summary of Quotes export", () => {
    expect(isItemsExport(csv)).toBe(true);
    expect(isItemsExport("Quote number,Quote title,Total value\n1,a,2")).toBe(false);
  });
  it("groups items by quote", () => {
    const m = parseItemsExport(csv);
    expect([...m.keys()]).toEqual(["554", "555"]);
    expect(m.get("554")!.map((i) => [i.title, i.monthly, i.oneTime])).toEqual([
      ["Paid Media Management", 3000, 0],
      ["Shopify Theme Build", 0, 12000],
    ]);
  });
});

describe("guessService", () => {
  it.each([
    ["Klaviyo Flows Build", "Email"],
    ["Google Ads Management", "Paid Media"],
    ["Amazon Ads (PPC) Management", "Retail Media"],
    ["Amazon Listing Optimization", "Amazon"],
    ["Shopify Development", "Web Dev"],
    ["Homepage UI/UX Design", "Web Design"],
    ["Product Photo Shoot", "Creative Dev"],
    ["Logo & Brand Identity", "Branding"],
    ["SEO Retainer", "SEO"],
    ["Loyalty discount", NOT_A_SERVICE],
    ["Miscellaneous", null],
  ])("%s → %s", (title, service) => {
    expect(guessService({ code: null, title, category: null })).toBe(service);
  });
});

describe("feesFromItems", () => {
  it("sums per line, skips non-services, keeps unmapped apart", () => {
    const items = itemsFromWebhook([
      { heading: "Paid Media Management", subscription: "Month, 1", item_total: 3000 },
      { heading: "Meta Ads Setup", item_total: 1000 },
      { heading: "Mystery", item_total: 500 },
      { heading: "Discount", item_total: -200 },
    ]);
    const { fees, unassigned } = feesFromItems(items, guessService);
    expect(fees).toEqual({ "Paid Media": { monthly: 3000, oneTime: 1000 } });
    expect(unassigned).toEqual({ monthly: 0, oneTime: 500 });
  });
  it("keys items by code, else title", () => {
    expect(itemKey({ code: "PM-01", title: "x" })).toBe("pm-01");
    expect(itemKey({ code: null, title: "  Paid  Media " })).toBe("paid media");
  });
});

describe("pickValueQuote", () => {
  const items = itemsFromWebhook([{ heading: "SEO", item_total: 1 }]);
  const q = (quoteNumber: string, o: { a?: boolean; d?: boolean; items?: boolean } = {}) => ({
    quoteNumber,
    acceptedAt: o.a ? new Date() : null,
    declinedAt: o.d ? new Date() : null,
    items: o.items === false ? null : items,
  });
  it("prefers the newest accepted, then the newest not declined", () => {
    expect(pickValueQuote([q("10", { a: true }), q("12"), q("11", { a: true })])?.quoteNumber).toBe("11");
    expect(pickValueQuote([q("10"), q("12", { d: true }), q("13", { items: false })])?.quoteNumber).toBe("10");
    expect(pickValueQuote([q("1", { items: false })])).toBeNull();
  });
});
