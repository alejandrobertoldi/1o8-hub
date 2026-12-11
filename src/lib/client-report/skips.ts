/**
 * "No report needed" overrides for client monthly reports. A skip covers one
 * month (to = from) or every month from `from` on (to = null), e.g. a client
 * signed mid-month or a brand that hasn't launched yet.
 */
import { shiftPeriod } from "./period";

export type ReportSkip = { id: string; code: string; from: string; to: string | null; reason: string | null };
export type SkipMode = "month" | "onward";

/** The skip that covers this client's month, if any (periods compare as YYYY-MM strings). */
export function skipFor(skips: ReportSkip[], code: string, period: string): ReportSkip | null {
  const c = code.toUpperCase();
  return skips.find((s) => s.code.toUpperCase() === c && s.from <= period && (s.to === null || period <= s.to)) ?? null;
}

/**
 * What turning reports back on for `period` does to the skip covering it:
 * a skip that starts this month goes away; an earlier one ends the month
 * before (so the months already skipped stay skipped).
 */
export function unskipPlan(skip: ReportSkip, period: string): { delete: true } | { endAt: string } {
  return skip.from >= period ? { delete: true } : { endAt: shiftPeriod(period, -1) };
}
