/**
 * Weekly hours compliance by team lead: each person's hours for one week
 * (Monday–Sunday) against 8 h × their workdays, grouped under the lead the
 * org chart puts them under, so a lead can be sent their team's gaps.
 * Pure helpers; the loader lives in weekly-compliance-server.ts.
 */

export type ComplianceRow = {
  userId: string;
  name: string;
  email: string | null;
  logged: number;
  /** Hours logged as PTO / holiday (already part of logged). */
  pto: number;
  expected: number;
  gap: number;
  /** Workdays (so far) with less than the daily minimum, nothing logged included. */
  shortDays: number;
};

export type Lead = { id: string; name: string; email: string | null };
export type LeadGroup = { lead: Lead | null; rows: ComplianceRow[]; short: number };

export type Seat = { id: string; parentId: string | null; person: { id: string; name: string | null; email: string | null } | null };

export const isCompliant = (r: Pick<ComplianceRow, "gap">) => r.gap <= 0;

/** Monday of the week a date falls in (YYYY-MM-DD). */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
export const addDays = (d: string, n: number) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The last full week before today (Monday). */
export const lastFullWeek = (today: string) => addDays(mondayOf(today), -7);

/**
 * A person's lead: walk up the org chart from their seat to the first seat
 * held by someone else. Falls back to the lead of a department they sit in.
 */
export function leadFor(
  userId: string,
  seats: Seat[],
  deptLead?: (userId: string) => Lead | null,
): Lead | null {
  const byId = new Map(seats.map((s) => [s.id, s]));
  const own = seats.filter((s) => s.person?.id === userId);
  for (const seat of own) {
    let p = seat.parentId ? byId.get(seat.parentId) : undefined;
    const seen = new Set<string>();
    while (p && !seen.has(p.id)) {
      seen.add(p.id);
      if (p.person && p.person.id !== userId)
        return { id: p.person.id, name: p.person.name ?? "—", email: p.person.email };
      p = p.parentId ? byId.get(p.parentId) : undefined;
    }
  }
  return deptLead?.(userId) ?? null;
}

/** Rows grouped by lead: teams with gaps first, then by lead name; "No lead" last. */
export function groupByLead(rows: ComplianceRow[], leadOf: (userId: string) => Lead | null): LeadGroup[] {
  const groups = new Map<string, LeadGroup>();
  for (const r of rows) {
    const lead = leadOf(r.userId);
    const k = lead?.id ?? "none";
    const g = groups.get(k) ?? { lead, rows: [], short: 0 };
    g.rows.push(r);
    if (!isCompliant(r)) g.short += 1;
    groups.set(k, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, rows: g.rows.sort((a, b) => b.gap - a.gap || a.name.localeCompare(b.name)) }))
    .sort((a, b) => {
      if (!a.lead !== !b.lead) return a.lead ? -1 : 1;
      return (b.short > 0 ? 1 : 0) - (a.short > 0 ? 1 : 0) || (a.lead?.name ?? "").localeCompare(b.lead?.name ?? "");
    });
}

const h = (n: number) => `${Math.round(n * 100) / 100} h`;

export function weekLabel(monday: string) {
  const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return `${fmt(monday)} – ${fmt(addDays(monday, 6))}`;
}

/** Plain text for Slack or a quick message. */
export function groupText(g: LeadGroup, monday: string): string {
  const short = g.rows.filter((r) => !isCompliant(r));
  const lines = [
    `Hours for the week of ${weekLabel(monday)}${g.lead ? ` (${g.lead.name}'s team)` : ""}: ${g.rows.length - short.length}/${g.rows.length} on track.`,
  ];
  if (short.length) {
    lines.push("Missing hours:");
    for (const r of short)
      lines.push(`• ${r.name}: ${h(r.logged)} of ${h(r.expected)} (${h(r.gap)} short${r.shortDays ? `, ${r.shortDays} day${r.shortDays === 1 ? "" : "s"} under 8 h` : ""})`);
  } else lines.push("Everyone logged their hours.");
  return lines.join("\n");
}
