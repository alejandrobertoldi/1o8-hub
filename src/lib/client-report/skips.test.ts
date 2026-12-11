import { describe, expect, it } from "vitest";
import { skipFor, unskipPlan, type ReportSkip } from "./skips";

const once: ReportSkip = { id: "a", code: "MRK", from: "2026-11", to: "2026-11", reason: "Signed in Dec" };
const onward: ReportSkip = { id: "b", code: "SLP", from: "2026-10", to: null, reason: "Not launched" };

describe("skipFor", () => {
  it("covers only its month for a one-month skip", () => {
    expect(skipFor([once], "mrk", "2026-11")).toBe(once);
    expect(skipFor([once], "MRK", "2026-12")).toBeNull();
  });
  it("covers every month from the start of an open-ended skip", () => {
    expect(skipFor([onward], "SLP", "2026-09")).toBeNull();
    expect(skipFor([onward], "SLP", "2027-03")).toBe(onward);
  });
});

describe("unskipPlan", () => {
  it("deletes a skip that starts this month", () => {
    expect(unskipPlan(once, "2026-11")).toEqual({ delete: true });
  });
  it("ends an earlier open-ended skip the month before", () => {
    expect(unskipPlan(onward, "2027-01")).toEqual({ endAt: "2026-12" });
  });
});
