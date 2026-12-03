import { describe, expect, it } from "vitest";
import { clientPrefill, matchClients, type ClientRow } from "./client-setup";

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
      quotes: [{ id: "1", quoteNumber: "560", title: null, status: "Accepted", url: "https://go.quotientapp.com/q/abc", monthlyTotal: 5000, oneTimeTotal: 2000, total: 7000, views: 1, lastEvent: null, lastEventAt: null }],
    });
    expect(p.fields).toMatchObject({ RetainerType: "Retainer", SOW: "Retainer", Term: "6 months", SOWURL: "https://go.quotientapp.com/q/abc", ClientContactEmail1: "pat@allinmeals.com" });
    expect(p.services).toEqual(["Paid Media", "Email Marketing", "Website"]);
  });
});
