import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { clientReports, clientReportSkips } from "@/lib/db/schema";
import { skipFor, unskipPlan, type ReportSkip, type SkipMode } from "./skips";

export async function loadSkips(): Promise<ReportSkip[]> {
  const rows = await db.select().from(clientReportSkips);
  return rows.map((r) => ({ id: r.id, code: r.clientIdCode, from: r.fromPeriod, to: r.toPeriod, reason: r.reason }));
}

/** The report already generated for a client's month, if any. */
export async function existingReport(code: string, period: string): Promise<{ id: string; status: string } | null> {
  const [r] = await db
    .select({ id: clientReports.id, status: clientReports.status })
    .from(clientReports)
    .where(and(eq(clientReports.clientIdCode, code.toUpperCase()), eq(clientReports.period, period)));
  return r ?? null;
}

/** Deletes a generated report (its texts and history go with it, by cascade). */
export async function deleteReport(id: string) {
  await db.delete(clientReports).where(eq(clientReports.id, id));
}

/** Marks a client's month (or every month from it on) as "no report needed". */
export async function skipReport(code: string, period: string, mode: SkipMode, reason: string | null, userId: string | null) {
  const existing = skipFor(await loadSkips(), code, period);
  if (existing) await unskip(existing, period);
  await db.insert(clientReportSkips).values({
    clientIdCode: code.toUpperCase(),
    fromPeriod: period,
    toPeriod: mode === "month" ? period : null,
    reason: reason?.trim().slice(0, 500) || null,
    createdBy: userId,
  });
}

/** Turns the report back on for this month (and the months after, for an open-ended skip). */
export async function unskipReport(code: string, period: string): Promise<boolean> {
  const s = skipFor(await loadSkips(), code, period);
  if (!s) return false;
  await unskip(s, period);
  return true;
}

async function unskip(s: ReportSkip, period: string) {
  const plan = unskipPlan(s, period);
  if ("delete" in plan) await db.delete(clientReportSkips).where(eq(clientReportSkips.id, s.id));
  else await db.update(clientReportSkips).set({ toPeriod: plan.endAt }).where(eq(clientReportSkips.id, s.id));
}
