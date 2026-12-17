import { describe, expect, it } from "vitest";
import { addDays, dueState, stepDueDate } from "./schedule";
import { buildNewClientSignedEmail } from "./new-client-signed";
import { isStepSatisfied, keepsBaselineStepsOpen } from "./steps";

describe("onboarding schedule", () => {
  it("counts SOP days from the signing date", () => {
    expect(stepDueDate("new_client_signed", "2026-12-15")).toBe("2026-12-15");
    expect(stepDueDate("send_onboarding_email", "2026-12-31")).toBe("2027-01-01");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });
  it("prefers a date set by hand and ignores junk", () => {
    expect(stepDueDate("drive_folders", "2026-12-15", "2026-12-20")).toBe("2026-12-20");
    expect(stepDueDate("drive_folders", "2026-12-15", "soon")).toBe("2026-12-16");
    expect(stepDueDate("drive_folders", null)).toBeNull();
    expect(stepDueDate("unknown_step", "2026-12-15")).toBeNull();
  });
  it("reads late, today, soon and done", () => {
    expect(dueState("2026-12-15", "2026-12-17", false)?.tone).toBe("late");
    expect(dueState("2026-12-15", "2026-12-17", false)?.label).toMatch(/^2 days late/);
    expect(dueState("2026-12-17", "2026-12-17", false)?.tone).toBe("today");
    expect(dueState("2026-12-18", "2026-12-17", false)?.tone).toBe("soon");
    expect(dueState("2026-12-15", "2026-12-17", true)?.tone).toBe("done");
    expect(dueState(null, "2026-12-17", false)).toBeNull();
  });
  it("treats skipped steps as done", () => {
    expect(isStepSatisfied({ key: "drive_folders", status: "skipped" })).toBe(true);
    expect(isStepSatisfied({ key: "drive_folders", status: "pending" })).toBe(false);
  });
  it("keeps Phase 1 open only for LAL and Merkato", () => {
    expect(keepsBaselineStepsOpen("LAL", "LALA")).toBe(true);
    expect(keepsBaselineStepsOpen("MKT", "Merkato")).toBe(true);
    expect(keepsBaselineStepsOpen("SLP", "Soulo Pop")).toBe(false);
  });
});

describe("New Client Signed email", () => {
  const quote = {
    clientIdCode: "ACM", clientName: "Acme <Co>", website: "acme.com", contactName: "Sam", contactEmail: "sam@acme.com",
    services: ["Paid Media", "Email"], monthly: 8000, oneTime: 2500, termMonths: 6, signedOn: "2026-12-15",
    quoteNumber: "Q-101", quoteUrl: "https://go.quotientapp.com/q/1", quoteStatus: "Accepted",
    lines: [{ title: "Meta Ads management", category: null, monthly: 5000, oneTime: 0 }], notes: ["Weekly calls"], dealUrl: null,
  };
  it("follows the SOP 1.2 template and escapes input", () => {
    const { subject, html } = buildNewClientSignedEmail({ quote, senderName: "Ops Person" });
    expect(subject).toBe("New Client Signed – Acme <Co>");
    for (const t of ["Client overview", "Services purchased", "$8,000", "$2,500", "6 months", "December 15, 2026", "Meta Ads management", "Weekly calls", "Quote Q-101", "update the AAC 1o8 tab"]) expect(html).toContain(t);
    expect(html).toContain("Acme &lt;Co&gt;");
    expect(html).not.toContain("<Co>");
  });
});
