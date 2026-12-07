/**
 * Team birthdays: month and day only ("MM-DD"), kept apart from the private
 * date of birth (user_profiles.date_of_birth), so the whole team can see them
 * without exposing anyone's age.
 */

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** "06-04" → "06-04"; anything that isn't a real month-day → null. */
export function normalizeBirthday(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(v.trim());
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1]) return null;
  return `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function daysInMonth(month: number): number {
  return DAYS_IN_MONTH[month - 1] ?? 31;
}

/** "06-04" → "June 4". */
export function formatBirthday(mmdd: string | null | undefined): string | null {
  const n = normalizeBirthday(mmdd);
  if (!n) return null;
  const [m, d] = n.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** The calendar date of a birthday in a year: "2026-06-04". Feb 29 → Feb 28 off leap years. */
export function birthdayInYear(mmdd: string, year: number): string | null {
  const n = normalizeBirthday(mmdd);
  if (!n) return null;
  const date = n === "02-29" && !isLeap(year) ? "02-28" : n;
  return `${year}-${date}`;
}
