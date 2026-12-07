import { describe, expect, it } from "vitest";
import { groupByLead, groupText, lastFullWeek, leadFor, type ComplianceRow, type Seat } from "./weekly-compliance";

const p = (id: string, name = id) => ({ id, name, email: `${id}@x.com` });
const seats: Seat[] = [
  { id: "ceo", parentId: null, person: p("jake") },
  { id: "ops", parentId: "ceo", person: null },
  { id: "paidLead", parentId: "ops", person: null },
  { id: "paid1", parentId: "paidLead", person: p("alex") },
  { id: "emailLead", parentId: "ops", person: p("tiff") },
  { id: "email1", parentId: "emailLead", person: p("ryshel") },
];
const row = (userId: string, logged: number, expected = 40): ComplianceRow => ({
  userId, name: userId, email: null, logged, pto: 0, expected, gap: Math.max(0, expected - logged), shortDays: logged < expected ? 1 : 0,
});

describe("leadFor", () => {
  it("takes the nearest seat above held by someone else, skipping open seats", () => {
    expect(leadFor("ryshel", seats)?.id).toBe("tiff");
    expect(leadFor("alex", seats)?.id).toBe("jake");
    expect(leadFor("tiff", seats)?.id).toBe("jake");
    expect(leadFor("jake", seats)).toBeNull();
  });
  it("falls back to the department lead when the person has no seat", () => {
    expect(leadFor("nobody", seats, () => ({ id: "d", name: "Dept lead", email: null }))?.id).toBe("d");
  });
});

describe("groupByLead", () => {
  it("puts teams with gaps first and counts who is short", () => {
    const groups = groupByLead([row("ryshel", 40), row("alex", 30), row("tiff", 40)], (id) => {
      const l = leadFor(id, seats);
      return l;
    });
    expect(groups.map((g) => [g.lead?.id, g.short])).toEqual([["jake", 1], ["tiff", 0]]);
    expect(groupText(groups[0], "2026-11-30")).toContain("alex: 30 h of 40 h (10 h short, 1 day under 8 h)");
  });
});

it("lastFullWeek is the Monday before this week's", () => {
  expect(lastFullWeek("2026-12-07")).toBe("2026-11-30");
  expect(lastFullWeek("2026-12-13")).toBe("2026-11-30");
});
