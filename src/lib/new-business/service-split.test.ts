import { describe, expect, it } from "vitest";
import { activitySummary, changedFields, pipelineByService, splitByService } from ".";

const deal = (over: Partial<Parameters<typeof splitByService>[0]> = {}) => ({
  services: ["Email", "Web"],
  serviceFees: {},
  monthlyFee: 4000,
  oneTimeFee: null,
  ...over,
});

describe("splitByService", () => {
  it("splits evenly when no line has an amount, marked estimated", () => {
    expect(splitByService(deal())).toEqual([
      { service: "Email", monthly: 2000, oneTime: 0, estimated: true },
      { service: "Web", monthly: 2000, oneTime: 0, estimated: true },
    ]);
  });
  it("keeps set amounts and gives the rest what is left", () => {
    const s = splitByService(deal({ services: ["Email", "Web", "SEO"], serviceFees: { Email: { monthly: 3000, oneTime: null } } }));
    expect(s.map((r) => [r.service, r.monthly, r.estimated])).toEqual([
      ["Email", 3000, false],
      ["Web", 500, true],
      ["SEO", 500, true],
    ]);
  });
  it("puts a deal with no line under Unassigned, not estimated", () => {
    expect(splitByService(deal({ services: [] }))).toEqual([{ service: "Unassigned", monthly: 4000, oneTime: 0, estimated: false }]);
  });
});

describe("pipelineByService", () => {
  it("covers open deals only, weighted by stage, biggest first", () => {
    const rows = pipelineByService([
      { ...deal({ services: ["Email"] }), stage: "proposal_sent", termMonths: 12, probabilityOverride: null },
      { ...deal({ services: ["Web"], monthlyFee: null, oneTimeFee: 10000 }), stage: "lead", termMonths: 12, probabilityOverride: null },
      { ...deal({ services: ["Email"] }), stage: "won", termMonths: 12, probabilityOverride: null },
    ]);
    expect(rows.map((r) => [r.service, r.deals, r.firstYear, r.weightedFirstYear])).toEqual([
      ["Email", 1, 48000, 24000],
      ["Web", 1, 10000, 1000],
    ]);
  });
});

describe("changedFields / activitySummary", () => {
  it("logs only fields that really changed", () => {
    const c = changedFields({ monthlyFee: 4000, services: ["Email"], nextStep: "Call" }, { monthlyFee: "4000", services: ["Email", "Web"], nextStep: "Call" });
    expect(c.map((x) => x.field)).toEqual(["services"]);
    expect(activitySummary({ kind: "edit", fromStage: null, toStage: null, note: null, changes: c })).toBe("Updated Service lines");
  });
  it("summarizes a stage move with its why", () => {
    expect(activitySummary({ kind: "stage", fromStage: "lead", toStage: "discovery", note: "Call went well", changes: [] })).toMatch(/→ .*: Call went well$/);
  });
});

import { closeChecklist, checklistMissing } from ".";
import { autoStage } from "./quotient";

describe("closeChecklist", () => {
  it("needs the contract, the client and its first onboarding steps", () => {
    const items = closeChecklist({ clientIdCode: null, closeChecklist: {} }, new Set());
    expect(checklistMissing(items).map((i) => i.key)).toEqual([
      "contractSent", "contractSigned", "client", "assign_team", "setup_asana", "drive_folders",
    ]);
  });
  it("'not needed' covers the contract; onboarding steps count once the client exists", () => {
    const at = { at: "2026-12-07T00:00:00Z", by: null };
    const items = closeChecklist(
      { clientIdCode: "ACM", closeChecklist: { contractNotNeeded: at } },
      new Set(["assign_team", "setup_asana", "drive_folders"]),
    );
    expect(checklistMissing(items)).toEqual([]);
  });
});

describe("autoStage", () => {
  it("moves on sent and accepted, never backwards", () => {
    expect(autoStage("quote_sent", "discovery")).toBe("proposal_sent");
    expect(autoStage("quote_sent", "contract_sent")).toBeNull();
    expect(autoStage("quote_accepted", "proposal_sent")).toBe("contract_sent");
    expect(autoStage("quote_accepted", "won")).toBeNull();
    expect(autoStage("quote_declined", "proposal_sent")).toBeNull();
  });
});
