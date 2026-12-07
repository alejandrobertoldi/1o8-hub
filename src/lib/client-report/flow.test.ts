import { describe, expect, it } from "vitest";
import { actionsFor, canAct, canEditReport, holdersFor, nextStatus, previousStatus, resolveFlowTeam, type FlowTeam, type FlowUserRow } from "./flow";

const users: FlowUserRow[] = [
  { id: "pm1", name: "Pat Manager", email: "pat@marketfoundry.agency", role: "editor" },
  { id: "pm1b", name: "Pat Manager", email: "pat@1o8.agency", role: "editor" },
  { id: "am1", name: "Alex Account", email: "alex@1o8.agency", role: "admin" },
  { id: "es1", name: "Aalap Strategist", email: "aalap@1o8.agency", role: "admin" },
  { id: "gone", name: "Old Timer", email: "old@1o8.agency", role: "editor", employmentStatus: "alumni" },
  { id: "cli", name: "Client Person", email: "c@brand.com", role: "client" },
];
const full = resolveFlowTeam(
  { ProjectManager_MF: "pat  manager", AccountManager_MF: "Alex Account", ExecutiveStrategist_MF: "Aalap Strategist" },
  users,
);
const p = (id: string, name = id) => ({ name, userIds: [id], email: null });

describe("resolveFlowTeam", () => {
  it("matches AAC names to active staff, every row of the person, preferring the 1o8 email", () => {
    expect(full.pm).toEqual([{ name: "Pat Manager", userIds: ["pm1", "pm1b"], email: "pat@1o8.agency" }]);
    expect(full.am[0].userIds).toEqual(["am1"]);
    expect(full.es[0].userIds).toEqual(["es1"]);
  });
  it("adds Project Manager 2, splits lists, keeps unmatched names and skips alumni and clients", () => {
    const t = resolveFlowTeam({ ProjectManager_MF: "Pat Manager, Old Timer", ProjectManager2_1o8: "Client Person" }, users);
    expect(t.pm.map((x) => [x.name, x.userIds])).toEqual([
      ["Pat Manager", ["pm1", "pm1b"]],
      ["Old Timer", []],
      ["Client Person", []],
    ]);
  });
});

describe("steps", () => {
  const noEs: FlowTeam = { pm: [p("pm")], am: [p("am")], es: [] };
  const noPm: FlowTeam = { pm: [], am: [p("am")], es: [p("es")] };
  it("moves PM → AM → ES → approved", () => {
    expect(nextStatus("draft", full)).toBe("am_review");
    expect(nextStatus("am_review", full)).toBe("es_review");
    expect(nextStatus("es_review", full)).toBe("approved");
  });
  it("skips roles the client has nobody in", () => {
    expect(nextStatus("am_review", noEs)).toBe("approved");
    expect(nextStatus("draft", noPm)).toBe("am_review");
    expect(previousStatus("es_review", { pm: [p("pm")], am: [], es: [p("es")] })).toBe("draft");
  });
  it("hands an empty PM step to the AM, and the approved report to the AM", () => {
    expect(holdersFor("draft", noPm)?.role).toBe("am");
    expect(holdersFor("approved", full)?.role).toBe("am");
    expect(holdersFor("sent", full)).toBeNull();
  });
});

describe("permissions", () => {
  it("lets only the step's holder act, plus owners", () => {
    expect(canAct("draft", full, { id: "pm1b", superPowers: false })).toBe(true);
    expect(canAct("draft", full, { id: "am1", superPowers: false })).toBe(false);
    expect(canAct("am_review", full, { id: "am1", superPowers: false })).toBe(true);
    expect(canAct("es_review", full, { id: "x", superPowers: true })).toBe(true);
    expect(canAct("sent", full, { id: "x", superPowers: true })).toBe(false);
  });
  it("locks editing once approved", () => {
    expect(canEditReport("es_review", full, { id: "es1", superPowers: false })).toBe(true);
    expect(canEditReport("approved", full, { id: "am1", superPowers: false })).toBe(false);
  });
});

describe("actionsFor", () => {
  it("offers approve on the PM step and no send back", () => {
    expect(actionsFor("draft", full).map((a) => [a.action, a.to, a.label])).toEqual([["approve", "am_review", "Approve, send to AM"]]);
  });
  it("offers approve and send back with a note in review", () => {
    expect(actionsFor("es_review", full).map((a) => [a.action, a.to, a.needsNote])).toEqual([
      ["approve", "approved", false],
      ["send_back", "am_review", true],
    ]);
  });
  it("reopens an approved report at the last staffed step", () => {
    expect(actionsFor("approved", full)).toEqual([{ action: "reopen", to: "es_review", label: "Reopen for changes", needsNote: true }]);
    expect(actionsFor("sent", full)).toEqual([]);
  });
});

import { reportDueOn, teamIsEmpty } from "./flow";

describe("reportDueOn / teamIsEmpty", () => {
  it("is the 10th of the next month, across the year end", () => {
    expect(reportDueOn("2026-11")).toBe("2026-12-10");
    expect(reportDueOn("2026-12")).toBe("2027-01-10");
  });
  it("flags a client with nobody on the report team", () => {
    expect(teamIsEmpty({ pm: [], am: [], es: [] })).toBe(true);
    expect(teamIsEmpty({ pm: [], am: [{ name: "A", userIds: [], email: null }], es: [] })).toBe(false);
  });
});
