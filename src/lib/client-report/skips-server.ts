import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { clientReportSkips } from "@/lib/db/schema";
import { skipFor, unskipPlan, type ReportSkip, type SkipMode } from "./skips";

export async function loadSkips(): Promise<ReportSkip[]> {
  const rows = await db.select().from(clientReportSkips);
  return rows.map((r) => ({ id: r.id, code: r.clientIdCode, from: r.fromPeriod, to: r.toPeriod, reason: r.reason }));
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
