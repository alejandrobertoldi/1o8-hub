// ═══════════════════════════════════════════════════════════════
// Onboarding due dates (Client Onboarding SOP v2, appendix A5).
// Every step is due a number of days after the quote was signed; a step
// can carry its own date instead (metadata.dueDate). Pure.
// ═══════════════════════════════════════════════════════════════

/** Days after signing by which each step should be done (SOP timing). */
export const STEP_DUE_DAY: Record<string, number> = {
  // Phase 1 — Share Signed Quote (Day 0, within 1–2 hours)
  verify_quote: 0,
  new_client_signed: 0,
  create_client: 0,
  // Phase 2 — Client Welcome (Day 1, within 24h of the internal notification)
  assign_team: 1,
  setup_asana: 1,
  drive_folders: 1,
  store_contract: 1,
  slack_channel: 1,
  access_checklist: 1,
  send_onboarding_email: 1,
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDate = (s: unknown): s is string => typeof s === "string" && ISO.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The step's own date if it has one, else signing day + its SOP offset; null when neither is known. */
export function stepDueDate(stepKey: string, signedOn: string | null, override?: unknown): string | null {
  if (isIsoDate(override)) return override;
  const day = STEP_DUE_DAY[stepKey];
  if (!signedOn || day === undefined) return null;
  return addDays(signedOn, day);
}

export type DueTone = "done" | "late" | "today" | "soon" | "later";

/** How a due date reads today: "Due Dec 18", "Due today", "2 days late"… */
export function dueState(due: string | null, today: string, satisfied: boolean): { label: string; tone: DueTone } | null {
  if (!due) return null;
  const pretty = new Date(`${due}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  if (satisfied) return { label: `Due ${pretty}`, tone: "done" };
  const left = daysBetween(today, due);
  if (left < 0) return { label: `${-left} day${left === -1 ? "" : "s"} late · was due ${pretty}`, tone: "late" };
  if (left === 0) return { label: `Due today (${pretty})`, tone: "today" };
  if (left <= 2) return { label: `Due ${pretty} · in ${left} day${left === 1 ? "" : "s"}`, tone: "soon" };
  return { label: `Due ${pretty}`, tone: "later" };
}
