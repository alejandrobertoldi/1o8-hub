/**
 * Hours AI report: what Claude reads and writes. Pure (no DB), so the packet
 * and the prompt can be tested; the call itself lives in ai-report-server.ts.
 *
 * The packet is built from the Capacity & budget numbers (buildInsights) for
 * the range and for the same-length range just before it, so Claude can say
 * what changed and not only what is.
 */
import type { TimeInsights } from "@/lib/time-logs/insights";
import { BILLING_TYPES, INTERNAL_CLIENT_CODE, PTO_REPORT_CODE } from "@/lib/time-logs/catalog";

const round1 = (n: number) => Math.round(n * 10) / 10;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const sortDesc = (m: Record<string, number>) =>
  Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, round1(v)]));

/** Notes kept per project / client department: enough to see what the time was for, short enough to stay cheap. */
const NOTES_PER_GROUP = 8;
const NOTE_LENGTH = 140;

export type HoursReport = {
  headline: string;
  summary: string;
  whereHoursGo: { area: string; hours: number; sharePct: number; comment: string }[];
  findings: { title: string; detail: string; severity: "high" | "medium" | "low" }[];
  opportunities: { title: string; action: string; hoursPerMonth: number; owner: string; effort: "low" | "medium" | "high" }[];
  dataQuality: string[];
};

export const HOURS_REPORT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["headline", "summary", "whereHoursGo", "findings", "opportunities", "dataQuality"],
  properties: {
    headline: { type: "string" },
    summary: { type: "string" },
    whereHoursGo: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["area", "hours", "sharePct", "comment"],
        properties: { area: { type: "string" }, hours: { type: "number" }, sharePct: { type: "number" }, comment: { type: "string" } },
      },
    },
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "detail", "severity"],
        properties: { title: { type: "string" }, detail: { type: "string" }, severity: { type: "string", enum: ["high", "medium", "low"] } },
      },
    },
    opportunities: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "action", "hoursPerMonth", "owner", "effort"],
        properties: {
          title: { type: "string" },
          action: { type: "string" },
          hoursPerMonth: { type: "number" },
          owner: { type: "string" },
          effort: { type: "string", enum: ["low", "medium", "high"] },
        },
      },
    },
    dataQuality: { type: "array", items: { type: "string" } },
  },
} as const;

type Entry = TimeInsights["entries"][number];

function notesOf(entries: Entry[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of [...entries].sort((a, b) => b.hours - a.hours)) {
    const n = e.note?.trim().replace(/\s+/g, " ");
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push(`${n.slice(0, NOTE_LENGTH)} (${e.hours} h, ${e.person})`);
    if (out.length >= NOTES_PER_GROUP) break;
  }
  return out;
}

function groupBy<T>(xs: T[], key: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
}

/** The numbers Claude gets: totals, splits, estimates, people and the notes that say what the time was for. */
export function buildHoursPacket(cur: TimeInsights, prev: TimeInsights | null) {
  const entries = cur.entries;
  const isPto = (e: Entry) => e.billingType === BILLING_TYPES.pto;
  const isInternal = (e: Entry) => !isPto(e) && e.client.toUpperCase() === INTERNAL_CLIENT_CODE;
  const isClient = (e: Entry) => e.billingType === BILLING_TYPES.client;

  const logged = sum(entries.map((e) => e.hours));
  const timeOff = sum(entries.filter(isPto).map((e) => e.hours));
  const internal = sum(entries.filter(isInternal).map((e) => e.hours));
  const client = sum(entries.filter(isClient).map((e) => e.hours));
  const worked = logged - timeOff;

  const internalProjects = [...groupBy(entries.filter(isInternal), (e) => e.projectName)]
    .map(([project, es]) => ({
      project,
      hours: round1(sum(es.map((e) => e.hours))),
      byWorkType: sortDesc(es.reduce<Record<string, number>>((m, e) => ((m[e.workType] = (m[e.workType] ?? 0) + e.hours), m), {})),
      people: [...new Set(es.map((e) => e.person))],
      notes: notesOf(es),
    }))
    .sort((a, b) => b.hours - a.hours);

  const clientEntries = groupBy(entries.filter(isClient), (e) => e.client);
  const clients = cur.clientVsEstimate
    .filter((c) => c.hours > 0)
    .map((c) => {
      const es = clientEntries.get(c.client) ?? [];
      return {
        client: c.client,
        name: c.clientName,
        hours: round1(c.hours),
        estimateForRange: c.estimate,
        usedPct: c.usedPct,
        overEstimate: c.overEstimate,
        people: [...new Set(es.map((e) => e.person))].length,
        departments: c.departments
          .filter((d) => d.hours > 0 || d.estimate)
          .map((d) => ({ department: d.department, hours: round1(d.hours), estimate: d.estimate, usedPct: d.usedPct })),
        // Meetings and account time per client: where agencies usually lose hours.
        meetingsAndAdmin: round1(
          sum(es.filter((e) => /meeting|admin|project management|account management/i.test(e.workType)).map((e) => e.hours)),
        ),
        notes: notesOf(es),
      };
    });

  const compliance = new Map(cur.compliance.map((c) => [c.name, c]));
  const people = cur.personStats.map((p) => {
    const depts = cur.byPersonDepartment[p.name] ?? {};
    const billing = cur.byPersonBilling[p.name] ?? {};
    const c = compliance.get(p.name);
    return {
      name: p.name,
      logged: round1(p.hours),
      timeOff: round1(billing[BILLING_TYPES.pto] ?? 0),
      clientWork: round1(billing[BILLING_TYPES.client] ?? 0),
      internal: round1(billing[BILLING_TYPES.internal] ?? 0),
      clients: p.clients,
      activeDays: p.activeDays,
      byWorkType: sortDesc(depts),
      expectedHours: c?.expectedHours ?? null,
      missingHours: c?.gap ?? null,
      workdaysUnderMinimum: c?.workdaysUnderMinimum ?? null,
    };
  });

  const noNote = entries.filter((e) => !isPto(e) && !e.note?.trim());
  const generalProject = entries.filter((e) => e.projectNumber.endsWith("00000"));

  return {
    range: { from: cur.range.from, to: cur.range.to, workdays: cur.range.workdays, workdaysSoFar: cur.range.workdaysSoFar },
    totals: {
      logged: round1(logged),
      worked: round1(worked),
      timeOff: round1(timeOff),
      clientWork: round1(client),
      internal: round1(internal),
      clientSharePctOfWorked: worked ? Math.round((client / worked) * 100) : 0,
      expectedHours: cur.totals.expectedHours,
      loggedPctOfExpected: cur.totals.loggedPct,
      peopleInScope: cur.totals.peopleInScope,
      peopleLogging: cur.totals.peopleLogging,
      activeClients: cur.totals.activeClients,
      entries: entries.length,
    },
    byWorkType: sortDesc(Object.fromEntries(Object.entries(cur.byWorkType).filter(([k]) => k !== "Time Off"))),
    weekly: cur.weekly.map((w) => ({ week: w.week, capacity: w.capacity, logged: round1(w.total) })),
    clients,
    internalProjects,
    people,
    dataQuality: {
      entriesWithoutNote: noNote.length,
      hoursWithoutNote: round1(sum(noNote.map((e) => e.hours))),
      hoursOnGeneralProjects: round1(sum(generalProject.map((e) => e.hours))),
      generalProjects: sortDesc(
        generalProject.reduce<Record<string, number>>((m, e) => ((m[e.projectNumber] = (m[e.projectNumber] ?? 0) + e.hours), m), {}),
      ),
      peopleNotLogging: cur.compliance.filter((c) => c.hoursLogged === 0 && c.expectedHours > 0).map((c) => c.name),
    },
    previousPeriod: prev
      ? {
          range: { from: prev.range.from, to: prev.range.to },
          logged: round1(prev.totals.hours),
          timeOff: round1(prev.billingTotals[BILLING_TYPES.pto] ?? 0),
          clientWork: round1(prev.billingTotals[BILLING_TYPES.client] ?? 0),
          internal: round1(prev.billingTotals[BILLING_TYPES.internal] ?? 0),
          byWorkType: sortDesc(Object.fromEntries(Object.entries(prev.byWorkType).filter(([k]) => k !== "Time Off"))),
          byClient: Object.fromEntries(
            prev.clientStats.filter((c) => c.client !== PTO_REPORT_CODE).map((c) => [c.client, round1(c.hours)]),
          ),
        }
      : null,
  };
}

export type HoursPacket = ReturnType<typeof buildHoursPacket>;

/** The same number of days, ending the day before `from`. */
export function previousRange(from: string, to: string) {
  const day = 86_400_000;
  const f = Date.parse(`${from}T00:00:00Z`);
  const t = Date.parse(`${to}T00:00:00Z`);
  const len = Math.round((t - f) / day) + 1;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { from: iso(f - len * day), to: iso(f - day) };
}

export const HOURS_REPORT_SYSTEM = `You are 1o8's operations analyst. 1o8 is a marketing agency (paid media, email & SMS, web dev, creative, SEO & content, social, account management). The team logs its time daily against a client (or 1O8 for the agency's own time), a department / type of work and a project, with an optional note.

Your job: tell the leadership team where the hours are going and what to change to get more of them into client work that is paid for, or to stop spending them.

How to read the data:
- "worked" excludes time off (PTO and holidays). Time off is not a problem to optimise; mention it only when it explains a drop in worked hours.
- Client estimates are the monthly hours the client pays for, prorated to the range. Hours above the estimate are work delivered that isn't paid for (over-servicing). Far below it can mean a client is under-served, or that people aren't logging.
- "1O8" / internal time is the agency's own work: internal meetings, admin, sales and new business, training, building the 1o8 Hub. Some of it is necessary; say which parts look heavy and why.
- Meetings, admin, project management and account management on client work are where agencies usually lose hours: look for them.
- Missing hours (logged below the 8 h per workday expected) are a data problem first: say so before drawing conclusions from thin data.
- Read the notes: they say what the time was really for. Quote them briefly when they make a point.

Rules:
- Use only the numbers in the data. Never invent a figure. Round hours to one decimal.
- Be specific: name the client, department, project or person. Generic advice ("improve efficiency") is a failure.
- Be candid but fair: this is read by the owners, not sent to the team. No blame language.
- hoursPerMonth on an opportunity is your estimate of hours a month it would free or recover; 0 when you can't estimate it.
- owner is who should act (a person, a department lead, or "Leadership").
- whereHoursGo: 4 to 8 areas that together explain most worked hours, biggest first; sharePct is of worked hours.
- findings: 3 to 7, most important first. opportunities: 3 to 7, biggest payoff first.
- dataQuality: problems in how hours are logged that limit this report (missing hours, entries without notes, too much on general projects); empty when there are none.
- Write in plain English, short sentences, no emojis, no markdown.`;

export function hoursReportPrompt(packet: HoursPacket, instruction?: string | null) {
  const parts = [
    `Analyse 1o8's logged hours from ${packet.range.from} to ${packet.range.to}.`,
    "",
    "Data (JSON):",
    JSON.stringify(packet),
  ];
  if (instruction?.trim()) parts.push("", `Focus asked for by the reader: ${instruction.trim()}`);
  return parts.join("\n");
}
