import { describe, expect, it } from "vitest";
import { clientPrefill, currentScope, matchClients, quoteClientMatch, type ClientRow } from "./client-setup";

const clients: ClientRow[] = [
  { clientIdCode: "KSS", clientName: "K9 Sport Sack", clientStatus: "Active", rawData: { BrandURL: "https://k9sportsack.com" } },
  { clientIdCode: "MSN", clientName: "MISSION", clientStatus: "Active", rawData: { ClientContactEmail1: "ana@mission.com" } },
  { clientIdCode: "GMX", clientName: "Gmail Brand", clientStatus: "Active", rawData: { ClientContactEmail1: "x@gmail.com" } },
];
const deal = (o: Partial<{ prospectName: string; website: string | null; contactEmail: string | null; otherEmails: string[] }>) => ({
  prospectName: "Other Co",
  website: null,
  contactEmail: null,
  otherEmails: [],
  ...o,
});

describe("matchClients", () => {
  it("matches on name, email and business domain", () => {
    expect(matchClients(deal({ prospectName: "K9 Sport Sack Inc." }), clients).map((m) => [m.clientIdCode, m.reason])).toEqual([["KSS", "name"]]);
    expect(matchClients(deal({ contactEmail: "ANA@mission.com" }), clients)[0]).toMatchObject({ clientIdCode: "MSN", reason: "email" });
    expect(matchClients(deal({ website: "www.k9sportsack.com/shop" }), clients)[0]).toMatchObject({ clientIdCode: "KSS", reason: "domain" });
  });
  it("ignores free mail domains", () => {
    expect(matchClients(deal({ contactEmail: "y@gmail.com" }), clients)).toEqual([]);
  });
});

describe("clientPrefill", () => {
  it("maps a retainer deal onto AAC fields and services", () => {
    const p = clientPrefill({
      prospectName: "All In Meals",
      website: "allinmeals.com",
      contactName: "Pat",
      contactEmail: "pat@allinmeals.com",
      services: ["Paid Media", "Email", "Web Dev"],
      monthlyFee: 5000,
      oneTimeFee: 2000,
      termMonths: 6,
      quotes: [{ id: "1", quoteNumber: "560", title: null, status: "Accepted", url: "https://go.quotientapp.com/q/abc", monthlyTotal: 5000, oneTimeTotal: 2000, total: 7000, views: 1, lastEvent: null, lastEventAt: null, sentAt: null, acceptedAt: null, validUntil: null, scope: null, hasWebhookItems: false }],
    });
    expect(p.fields).toMatchObject({ RetainerType: "Retainer", SOW: "Retainer", Term: "6 months", SOWURL: "https://go.quotientapp.com/q/abc", ClientContactEmail1: "pat@allinmeals.com" });
    expect(p.services).toEqual(["Paid Media", "Email Marketing", "Website"]);
  });
});

describe("quoteClientMatch", () => {
  const clients = [
    { clientIdCode: "AIM", clientName: "All In Meals", clientStatus: "Active", rawData: { ClientContactEmail1: "hamilton@allinmeals.com" } },
    { clientIdCode: "SMK", clientName: "Smack Pet Food", clientStatus: "Active", rawData: {} },
    { clientIdCode: "1O8", clientName: "1o8", clientStatus: "Active", rawData: {} },
  ];
  const q = (o: Partial<{ companyName: string; forName: string; contactEmail: string; title: string }>) => ({
    companyName: null, forName: null, contactEmail: null, title: null, ...o,
  });
  it("matches by contact email first", () => {
    expect(quoteClientMatch(q({ contactEmail: "hamilton@allinmeals.com" }), clients)?.clientIdCode).toBe("AIM");
  });
  it("falls back to a client name in the title, never 1o8 itself", () => {
    expect(quoteClientMatch(q({ forName: "1o8", contactEmail: "admin@1o8.agency", title: "All in Meals 1 Day Shoot" }), clients)?.clientIdCode).toBe("AIM");
  });
  it("matches by company name", () => {
    expect(quoteClientMatch(q({ companyName: "Smack Pet Food" }), clients)?.clientIdCode).toBe("SMK");
  });
  it("returns null when nothing fits", () => {
    expect(quoteClientMatch(q({ companyName: "Unknown Co", title: "Retainer" }), clients)).toBeNull();
  });
});

describe("currentScope", () => {
  it("is the latest accepted quote", () => {
    const qs = [
      { n: 1, acceptedAt: "2026-01-01T00:00:00Z", status: "Accepted" },
      { n: 2, acceptedAt: "2026-06-01T00:00:00Z", status: "Accepted" },
      { n: 3, acceptedAt: null, status: "Awaiting acceptance" },
    ];
    expect(currentScope(qs)?.n).toBe(2);
    expect(currentScope([qs[2]])).toBeNull();
  });
});
