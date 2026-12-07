export const runtime = "nodejs";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { hasHoursReportsAccess } from "@/lib/roles";
import { hoursTeamScope } from "@/lib/hours/team-scope";
import { isValidDateString } from "@/lib/hours/validation";
import { lastFullWeek, mondayOf } from "@/lib/hours/weekly-compliance";
import { emailLead, weeklyCompliance } from "@/lib/hours/weekly-compliance-server";

const today = () => new Date().toISOString().slice(0, 10);
const weekOf = (v: unknown) => (typeof v === "string" && isValidDateString(v) ? mondayOf(v) : lastFullWeek(today()));

/** GET ?week=YYYY-MM-DD — that week's hours per person, grouped by lead (default: last full week). */
export async function GET(req: NextRequest) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasHoursReportsAccess(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const scope = await hoursTeamScope(session.user);
  return NextResponse.json(await weeklyCompliance(weekOf(req.nextUrl.searchParams.get("week")), scope));
}

/** POST { week, groupKeys: [...] } — emails each picked group to its lead. */
export async function POST(req: NextRequest) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasHoursReportsAccess(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { week?: unknown; groupKeys?: unknown } | null;
  const groupKeys = Array.isArray(body?.groupKeys) ? body.groupKeys.filter((x): x is string => typeof x === "string") : [];
  if (!groupKeys.length) return NextResponse.json({ error: "groupKeys is required" }, { status: 400 });
  const scope = await hoursTeamScope(session.user);
  const data = await weeklyCompliance(weekOf(body?.week), scope);
  const results = [];
  for (const g of data.groups.filter((g) => g.lead && groupKeys.includes(g.key))) {
    const r = await emailLead(g, data.week, { name: session.user.name ?? null, email: session.user.email ?? null });
    results.push({ lead: `${g.lead!.name} (${g.label})`, ...r });
  }
  return NextResponse.json({ results });
}
