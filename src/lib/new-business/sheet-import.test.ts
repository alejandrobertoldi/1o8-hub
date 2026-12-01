import { describe, expect, it } from "vitest";
import {
  lostCategoryFrom,
  mapProspects,
  oneTimeFrom,
  quoteNumbersFrom,
  sheetDate,
  valueSourceFrom,
} from "./sheet-import";

const HEAD =
  "Date Added,Business Unit,Company,Contact Name,Title,Email,Phone,Website / LinkedIn,Industry,Company Size,Lead Source,Referred By,Owner,Stage,Project Type,Scope Category,Est. Monthly Fee ($),Probability,Weighted Monthly ($),Last Touch,Next Step,Next Step Date,In Streak?,Streak Box Link,Notes,Estimate Basis (Nov 24)";
const owners = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Aalap Example" },
  { id: "22222222-2222-4222-8222-222222222222", name: "Jake Example" },
];
const row = (cells: string[]) =>
  cells
    .map((c) => (/[,"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c))
    .join(",");
const csv = [
  "",
  HEAD,
  row([
    "11/02/2026",
    "1O8",
    "Acme Foods",
    "Pat Lee; Sam Roe",
    "CEO",
    "pat@acme.com; sam@acme.com",
    "#ERROR!",
    "acme.com",
    "Food",
    "",
    "Partner Network",
    "Breef",
    "Aalap",
    "Pitched-Contract Sent",
    "Strategy",
    "",
    "$8,000",
    "50%",
    "$4,000",
    "11/17/2026",
    "Send MSA PDF + revised estimate (Quotient #552)",
    "11/24/2026",
    "Yes",
    "https://streak.example/box",
    "Contract sent 11/13.",
    "1O8 default $8,000",
  ]),
  row([
    "11/02/2026",
    "1O8",
    "Rainy Co",
    "Lee",
    "",
    "lee@rainy.co",
    "",
    "",
    "Consumer Goods",
    "",
    "Past Client",
    "",
    "Aalap",
    "Closed - Won",
    "Content",
    "Projects",
    "$4,933",
    "100%",
    "$4,933",
    "10/30/2026",
    "Won",
    "",
    "Yes",
    "",
    "Quote #534 accepted.",
    "$29,600 one-time / 6 = $4,933",
  ]),
  row([
    "11/02/2026",
    "1O8",
    "Moon Pets",
    "Ace",
    "",
    "ace@moon.com",
    "",
    "",
    "Pets",
    "",
    "",
    "",
    "Aalap",
    "Closed - Lost",
    "Web Dev",
    "",
    "",
    "",
    "",
    "11/10/2026",
    "Chose another agency 11/10; revisit May 2027",
    "",
    "Yes",
    "",
    "",
    "",
  ]),
  row([
    "09/15/2026",
    "1O8",
    "Unique Co",
    "Jo",
    "",
    "jo@unique.com",
    "",
    "",
    "Food",
    "",
    "Referral",
    "",
    "Partner",
    "Lead",
    "Amazon",
    "",
    "$10,500",
    "75%",
    "",
    "",
    "Set up a call",
    "",
    "Yes",
    "",
    "",
    "",
  ]),
  row([
    "09/15/2026",
    "Market Foundry",
    "MF Brand",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "Jake",
    "Lead",
    "Amazon",
    "",
    "$3,750",
    "25%",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
  ]),
  row([
    "11/02/2026",
    "",
    "No Unit",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "Aalap",
    "Capability Meet",
    "",
    "",
    "$8,000",
    "25%",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
  ]),
].join("\n");

describe("mapProspects", () => {
  const { rows } = mapProspects(csv, owners);
  const by = (c: string) => rows.find((r) => r.company === c)!;
  it("imports 1O8 rows and says why the others are skipped", () => {
    expect(rows.map((r) => [r.company, r.skipped])).toEqual([
      ["Acme Foods", null],
      ["Rainy Co", null],
      ["Moon Pets", null],
      ["Unique Co", null],
      ["MF Brand", "Market Foundry deal (only 1O8 is imported)"],
      ["No Unit", "No business unit on the row"],
    ]);
  });
  it("maps contacts, owner, source, stage, value and quote numbers", () => {
    expect(by("Acme Foods").values).toMatchObject({
      contactEmail: "pat@acme.com",
      otherEmails: ["sam@acme.com"],
      contactPhone: null,
      ownerId: owners[0].id,
      source: "partner",
      referredBy: "Breef",
      stage: "contract_sent",
      monthlyFee: 8000,
      oneTimeFee: null,
      valueSource: "default",
      probabilityOverride: null,
      quoteNumbers: ["552"],
      nextStepDate: "2026-11-24",
      lastTouchDate: "2026-11-17",
      services: ["Strategy"],
    });
    expect(by("Acme Foods").createdAt).toBe("2026-11-02");
  });
  it("reads a one-time fee back out of the ÷ 6 rule", () => {
    expect(by("Rainy Co").values).toMatchObject({
      stage: "won",
      monthlyFee: null,
      oneTimeFee: 29_600,
      valueSource: "quote",
      quoteNumbers: ["534"],
    });
  });
  it("keeps lost reasons and revisit dates", () => {
    expect(by("Moon Pets").values).toMatchObject({
      stage: "lost",
      lostCategory: "chose_other",
      revisitDate: "2027-05-01",
      valueSource: "none",
    });
  });
  it("keeps a hand-set probability as an override, and leaves unknown owners empty", () => {
    expect(by("Unique Co").values).toMatchObject({
      probabilityOverride: 0.75,
      ownerId: null,
    });
    expect(by("Unique Co").warnings.join(" ")).toMatch(/Owner "Partner"/);
  });
});

describe("helpers", () => {
  it("parses the sheet's formats", () => {
    expect(sheetDate("12/1/2026")).toBe("2026-12-01");
    expect(
      oneTimeFrom("Low end: product photography from $5K one-time / 6 = $833"),
    ).toBe(5000);
    expect(quoteNumbersFrom("Quote #483 ($7K), Quotient #554")).toEqual([
      "483",
      "554",
    ]);
    expect(
      valueSourceFrom(
        "Low end of $2K-$10K/mo range from call (not a quote)",
        true,
      ),
    ).toBe("verbal");
    expect(valueSourceFrom("Proposal 11/23: Option A $2,500/mo", true)).toBe(
      "quote",
    );
    expect(lostCategoryFrom("$10K scope; client said over budget 10/29.")).toBe(
      "price",
    );
  });
});
