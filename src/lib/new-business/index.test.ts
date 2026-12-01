import { describe, expect, it } from "vitest";
import {
  canUseNewBusiness,
  dealProbability,
  firstYearValue,
  isPitchProjectNumber,
  normalizeSource,
  normalizeStage,
  opportunitySchema,
  pipelineTotals,
  pitchProjectNumber,
} from ".";

describe("pitch project numbers", () => {
  it("pads the sequence under 1O87", () => {
    expect(pitchProjectNumber(1)).toBe("1O870001");
    expect(pitchProjectNumber(123)).toBe("1O870123");
  });
  it("recognises pitch numbers only", () => {
    expect(isPitchProjectNumber("1O870001")).toBe(true);
    expect(isPitchProjectNumber("1o870001")).toBe(true);
    expect(isPitchProjectNumber("1O890003")).toBe(false);
    expect(isPitchProjectNumber("BRN08399")).toBe(false);
  });
});

describe("canUseNewBusiness", () => {
  it("lets owners in without the section", () => {
    expect(canUseNewBusiness("owner", [])).toBe(true);
  });
  it("needs the section for super admins, admins and editors", () => {
    expect(canUseNewBusiness("super_admin", [])).toBe(false);
    expect(canUseNewBusiness("super_admin", ["new-business"])).toBe(true);
    expect(canUseNewBusiness("admin", [])).toBe(false);
    expect(canUseNewBusiness("editor", ["calendar"])).toBe(false);
    expect(canUseNewBusiness("editor", ["new-business"])).toBe(true);
  });
  it("never lets viewers or portal roles in", () => {
    expect(canUseNewBusiness("viewer", ["new-business"])).toBe(false);
    expect(canUseNewBusiness("client", ["new-business"])).toBe(false);
  });
});

describe("opportunitySchema", () => {
  it("normalises empty optional fields to null", () => {
    const r = opportunitySchema.parse({
      prospectName: " Griller's Gold ",
      website: "",
      contactEmail: "",
      ownerId: "",
      source: "",
      monthlyFee: null,
    });
    expect(r).toMatchObject({
      prospectName: "Griller's Gold",
      website: null,
      contactEmail: null,
      ownerId: null,
      source: null,
      monthlyFee: null,
      stage: "lead",
      businessUnit: "1O8",
      valueSource: "none",
    });
  });
  it("rejects an unknown stage", () => {
    expect(
      opportunitySchema.safeParse({ prospectName: "X", stage: "signed" })
        .success,
    ).toBe(false);
  });
});

describe("stages", () => {
  it("maps beta stage and source ids onto the new lists", () => {
    expect(normalizeStage("contact")).toBe("lead");
    expect(normalizeStage("quote_sent")).toBe("proposal_sent");
    expect(normalizeStage("won")).toBe("won");
    expect(normalizeSource("upsell")).toBe("past_client");
  });
  it("uses the override only on open deals", () => {
    expect(dealProbability({ stage: "lead", probabilityOverride: 0.75 })).toBe(
      0.75,
    );
    expect(dealProbability({ stage: "lead", probabilityOverride: null })).toBe(
      0.1,
    );
    expect(dealProbability({ stage: "won", probabilityOverride: 0.75 })).toBe(
      1,
    );
  });
});

describe("values", () => {
  it("first-year value is monthly × term (max 12) plus one-time", () => {
    expect(
      firstYearValue({ monthlyFee: 5000, oneTimeFee: null, termMonths: null }),
    ).toBe(60_000);
    expect(
      firstYearValue({ monthlyFee: 2500, oneTimeFee: 1000, termMonths: 3 }),
    ).toBe(8_500);
    expect(
      firstYearValue({
        monthlyFee: null,
        oneTimeFee: 29_600,
        termMonths: null,
      }),
    ).toBe(29_600);
    expect(
      firstYearValue({ monthlyFee: null, oneTimeFee: null, termMonths: null }),
    ).toBeNull();
  });
  it("totals open deals only and counts estimates and gaps", () => {
    const t = pipelineTotals([
      {
        stage: "discovery",
        monthlyFee: 10_000,
        oneTimeFee: null,
        termMonths: null,
        probabilityOverride: null,
        valueSource: "default",
      },
      {
        stage: "proposal_sent",
        monthlyFee: null,
        oneTimeFee: 20_000,
        termMonths: null,
        probabilityOverride: null,
        valueSource: "quote",
      },
      {
        stage: "won",
        monthlyFee: 5_000,
        oneTimeFee: null,
        termMonths: null,
        probabilityOverride: null,
        valueSource: "quote",
      },
      {
        stage: "lead",
        monthlyFee: null,
        oneTimeFee: null,
        termMonths: null,
        probabilityOverride: null,
        valueSource: "none",
      },
    ]);
    expect(t).toMatchObject({
      count: 3,
      monthly: 10_000,
      oneTime: 20_000,
      firstYear: 140_000,
      noValue: 1,
      estimates: 1,
    });
    expect(t.weightedFirstYear).toBe(120_000 * 0.4 + 20_000 * 0.5);
  });
});
