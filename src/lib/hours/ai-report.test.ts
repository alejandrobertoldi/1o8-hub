import { describe, expect, it } from "vitest";
import { buildHoursPacket, previousRange } from "./ai-report";
import type { TimeInsights } from "@/lib/time-logs/insights";

const entry = (o: Partial<TimeInsights["entries"][number]>) => ({
  date: "2026-11-03",
  person: "Ana",
  client: "PURA",
  workType: "Paid Media",
  projectNumber: "PURA08132",
  projectName: "Campaign build",
  billingType: "Client work",
  hours: 1,
  note: null,
  ...o,
});

const insights = (entries: ReturnType<typeof entry>[]) =>
  ({
    range: { from: "2026-11-01", to: "2026-11-30", workdays: 20, workdaysSoFar: 20 },
    totals: { hours: entries.reduce((a, e) => a + e.hours, 0), expectedHours: 160, loggedPct: 50, peopleInScope: 1, peopleLogging: 1, activeClients: 1 },
    entries,
    clientVsEstimate: [{ client: "PURA", clientName: "Pura", hours: 6, estimate: 4, usedPct: 150, overEstimate: 2, departments: [] }],
    personStats: [{ userId: "u1", name: "Ana", hours: 18, entries: 4, activeDays: 3, avgPerDay: 6, clients: 1, clientSharePct: 33 }],
    byPersonDepartment: { Ana: { "Paid Media": 6, "1o8 Hub": 4 } },
    byPersonBilling: { Ana: { "Client work": 6, "Internal (non-billable)": 4, "PTO / Holiday": 8 } },
    compliance: [{ userId: "u1", name: "Ana", email: "a@x", role: "editor", hoursLogged: 18, expectedHours: 160, gap: 142, workdaysLogged: 3, workdaysUnderMinimum: 18 }],
    byWorkType: { "Paid Media": 6, "1o8 Hub": 4, "Time Off": 8 },
    weekly: [{ week: "2026-11-02", capacity: 40, total: 18 }],
    billingTotals: { "Client work": 6 },
    clientStats: [{ client: "PURA", hours: 6, entries: 2, people: 1, share: 33 }],
  }) as unknown as TimeInsights;

describe("previousRange", () => {
  it("is the same number of days just before", () => {
    expect(previousRange("2026-12-01", "2026-12-31")).toEqual({ from: "2026-10-31", to: "2026-11-30" });
    expect(previousRange("2026-11-09", "2026-11-15")).toEqual({ from: "2026-11-02", to: "2026-11-08" });
  });
});

describe("buildHoursPacket", () => {
  const cur = insights([
    entry({ hours: 5, note: "Meta ads build" }),
    entry({ hours: 1, workType: "Client Meetings", note: "Weekly call" }),
    entry({ client: "1O8", projectNumber: "1O890007", projectName: "1o8 Hub (build & maintenance)", workType: "1o8 Hub", billingType: "Internal (non-billable)", hours: 4, note: "Hours report" }),
    entry({ client: "PTO", projectNumber: "1O890001", projectName: "PTO", workType: "Time Off", billingType: "PTO / Holiday", hours: 8 }),
  ]);
  const p = buildHoursPacket(cur, null);

  it("splits worked time from time off", () => {
    expect(p.totals).toMatchObject({ logged: 18, worked: 10, timeOff: 8, clientWork: 6, internal: 4, clientSharePctOfWorked: 60 });
    expect(p.byWorkType).not.toHaveProperty("Time Off");
  });
  it("groups 1o8's own time by project with its notes", () => {
    expect(p.internalProjects).toEqual([
      { project: "1o8 Hub (build & maintenance)", hours: 4, byWorkType: { "1o8 Hub": 4 }, people: ["Ana"], notes: ["Hours report (4 h, Ana)"] },
    ]);
  });
  it("gives each client its estimate, meetings and notes", () => {
    expect(p.clients[0]).toMatchObject({ client: "PURA", hours: 6, overEstimate: 2, meetingsAndAdmin: 1 });
    expect(p.clients[0].notes).toEqual(["Meta ads build (5 h, Ana)", "Weekly call (1 h, Ana)"]);
  });
  it("flags work entries without notes (time off needs none)", () => {
    expect(p.dataQuality).toMatchObject({ entriesWithoutNote: 0, hoursWithoutNote: 0 });
    const q = buildHoursPacket(insights([entry({ hours: 2 })]), null);
    expect(q.dataQuality).toMatchObject({ entriesWithoutNote: 1, hoursWithoutNote: 2 });
  });
});
