import { describe, expect, it } from "vitest";
import {
  matchQuote,
  needsLinking,
  parseQuotesExport,
  parseWebhook,
  quoteHref,
  quoteStatusLabel,
  splitTotals,
  suggestedStage,
  type MatchableDeal,
} from "./quotient";

const payload = {
  event_name: "quote_accepted",
  quote_number: "00554",
  title: "Studio shoot",
  quote_url: "https://go.quotientapp.com/q/abc",
  for: "Acme Foods",
  first_sent: "2026-11-20 14:03:22",
  valid_until: "2026-12-20 00:00:00",
  quote_status: "accepted",
  currency: "USD",
  total_excludes_tax: "13,400.00",
  quote_for: {
    name_first: "Pat",
    name_last: "Lee",
    email: "Pat@AcmeFoods.com",
    company_name: "Acme Foods",
  },
  selected_items: [
    { heading: "Shoot", item_total: "10,400.00", subscription: "" },
    {
      heading: "Retainer",
      item_total: "3,000.00",
      subscription: "Month, 3, 12",
    },
  ],
  accepted: { when: "2026-11-23 09:00:00", by: "Pat Lee" },
};

describe("parseWebhook", () => {
  it("reads the quote, its monthly/one-time split and the event", () => {
    const r = parseWebhook(payload)!;
    expect(r.quote).toMatchObject({
      quoteNumber: "554",
      contactEmail: "pat@acmefoods.com",
      contactName: "Pat Lee",
      total: 13_400,
      monthlyTotal: 3_000,
      oneTimeTotal: 10_400,
      validUntil: "2026-12-20",
    });
    expect(r.event).toMatchObject({ event: "quote_accepted", by: "Pat Lee" });
    expect(r.event.at.toISOString()).toBe("2026-11-23T09:00:00.000Z");
  });
  it("ignores posts without a quote number or with an unknown event", () => {
    expect(parseWebhook({ ...payload, quote_number: "" })).toBeNull();
    expect(
      parseWebhook({ ...payload, event_name: "quote_expired" }),
    ).toBeNull();
  });
});

describe("splitTotals", () => {
  it("turns weekly and yearly subscriptions into monthly", () => {
    expect(
      splitTotals([
        { item_total: 100, subscription: "Week, 1" },
        { item_total: 1200, subscription: "Year, 1" },
      ]),
    ).toEqual({ monthly: 533.33, oneTime: null });
  });
});

describe("matchQuote", () => {
  const deal = (
    id: string,
    over: Partial<MatchableDeal> = {},
  ): MatchableDeal => ({
    id,
    stage: "proposal_sent",
    prospectName: id,
    website: null,
    contactEmail: null,
    otherEmails: [],
    quoteNumbers: [],
    ...over,
  });
  const q = {
    quoteNumber: "554",
    contactEmail: "pat@acmefoods.com",
    companyName: "Acme Foods",
  };
  it("prefers the quote number, then the email, the domain and the company", () => {
    expect(
      matchQuote(q, [
        deal("a", { quoteNumbers: ["554"] }),
        deal("b", { contactEmail: "pat@acmefoods.com" }),
      ])?.deal.id,
    ).toBe("a");
    expect(
      matchQuote(q, [deal("b", { otherEmails: ["pat@acmefoods.com"] })])
        ?.reason,
    ).toBe("email");
    expect(
      matchQuote(q, [deal("c", { website: "https://www.acmefoods.com/shop" })])
        ?.reason,
    ).toBe("domain");
    expect(matchQuote(q, [deal("Acme Foods Inc")])?.reason).toBe("company");
  });
  it("never matches on a free-mail domain and leaves a tie for a person", () => {
    expect(
      matchQuote({ ...q, contactEmail: "x@gmail.com", companyName: null }, [
        deal("d", { contactEmail: "y@gmail.com" }),
      ]),
    ).toBeNull();
    expect(
      matchQuote(q, [
        deal("e", { website: "acmefoods.com" }),
        deal("f", { website: "acmefoods.com" }),
      ]),
    ).toBeNull();
    expect(
      matchQuote(q, [
        deal("e", { website: "acmefoods.com" }),
        deal("f", { website: "acmefoods.com", stage: "won" }),
      ])?.deal.id,
    ).toBe("e");
  });
});

describe("status and suggestions", () => {
  it("works out Expired from valid-until", () => {
    expect(
      quoteStatusLabel(
        {
          status: "awaiting acceptance",
          lastEvent: "quote_sent",
          validUntil: "2026-11-01",
          acceptedAt: null,
          declinedAt: null,
        },
        "2026-12-01",
      ),
    ).toBe("Expired");
    expect(
      quoteStatusLabel(
        {
          status: null,
          lastEvent: null,
          validUntil: "2026-11-01",
          acceptedAt: new Date(),
          declinedAt: null,
        },
        "2026-12-01",
      ),
    ).toBe("Accepted");
  });
  it("suggests the next stage from the event", () => {
    expect(suggestedStage("quote_accepted", "proposal_sent")).toBe("contract_sent");
    expect(suggestedStage("quote_accepted", "contract_sent")).toBeNull();
    expect(suggestedStage("quote_accepted", "lost")).toBe("contract_sent");
    expect(suggestedStage("quote_declined", "proposal_sent")).toBe("lost");
    expect(suggestedStage("quote_sent", "capability_meet")).toBe(
      "proposal_sent",
    );
    expect(suggestedStage("quote_sent", "contract_sent")).toBeNull();
    expect(suggestedStage("quote_declined", "won")).toBeNull();
  });
});

describe("parseQuotesExport", () => {
  it("reads the Summary of Quotes columns", () => {
    const csv =
      'Quote number,Quote title,For name,First name,Last name,Email,Total value,Currency,Quote status,Last status change,Sent when,Expiry date\n552,"Retainer, phase 1",Acme Foods,Pat,Lee,pat@acmefoods.com,"8,000.00",USD,Accepted,2026-11-23 09:00:00,2026-11-20 14:00:00,2026-12-20 00:00:00\n';
    const { quotes } = parseQuotesExport(csv);
    expect(quotes).toHaveLength(1);
    expect(quotes[0]).toMatchObject({
      quoteNumber: "552",
      title: "Retainer, phase 1",
      total: 8000,
      status: "accepted",
      contactName: "Pat Lee",
      validUntil: "2026-12-20",
    });
  });
  it("says when the file is not the export", () => {
    expect(parseQuotesExport("Name,Total\nx,1").missing).toEqual([
      "Quote number",
    ]);
  });
});

describe("quote links", () => {
  it("makes Quotient's path a full URL and leaves full URLs alone", () => {
    expect(quoteHref("/q/abc.def")).toBe("https://go.quotientapp.com/q/abc.def");
    expect(quoteHref("https://go.quotientapp.com/q/x")).toBe("https://go.quotientapp.com/q/x");
    expect(quoteHref("  ")).toBeNull();
    expect(quoteHref(null)).toBeNull();
  });
  it("reads a number + link list as link-only rows", () => {
    const { quotes } = parseQuotesExport("Quote number,Quote URL\n#552,/q/tok1\n553,https://go.quotientapp.com/q/tok2\n");
    expect(quotes.map((q) => [q.quoteNumber, q.url, q.title, q.total, q.status])).toEqual([
      ["552", "https://go.quotientapp.com/q/tok1", null, null, null],
      ["553", "https://go.quotientapp.com/q/tok2", null, null, null],
    ]);
  });
});

describe("needsLinking", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  it("keeps open quotes, drops expired ones", () => {
    expect(needsLinking({ status: "Awaiting acceptance", sentAt: "2026-06-01T00:00:00Z", settledAt: null }, now)).toBe(true);
    expect(needsLinking({ status: "Expired", sentAt: "2026-11-20T00:00:00Z", settledAt: null }, now)).toBe(false);
  });
  it("keeps accepted / declined quotes for two weeks only", () => {
    expect(needsLinking({ status: "Accepted", sentAt: "2026-11-01T00:00:00Z", settledAt: "2026-11-25T00:00:00Z" }, now)).toBe(true);
    expect(needsLinking({ status: "Accepted", sentAt: "2026-10-01T00:00:00Z", settledAt: "2026-10-05T00:00:00Z" }, now)).toBe(false);
    expect(needsLinking({ status: "Declined", sentAt: "2026-11-28T00:00:00Z", settledAt: null }, now)).toBe(true);
  });
});

describe("export statuses", () => {
  it("does not read Awaiting acceptance as accepted", async () => {
    const { isAcceptedStatus, isDeclinedStatus } = await import("./quotient");
    expect(isAcceptedStatus("awaiting acceptance")).toBe(false);
    expect(isAcceptedStatus("Accepted")).toBe(true);
    expect(isAcceptedStatus("completed")).toBe(true);
    expect(isDeclinedStatus("Declined")).toBe(true);
    expect(isDeclinedStatus("awaiting acceptance")).toBe(false);
  });
});
