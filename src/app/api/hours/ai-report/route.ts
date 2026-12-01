export const runtime = "nodejs";
export const maxDuration = 300;

import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { hasHoursReportsAccess } from "@/lib/roles";
import { isValidDateString } from "@/lib/hours/validation";
import { hoursTeamScope } from "@/lib/hours/team-scope";
import { generateHoursReport, HoursReportError, latestHoursReport, reportScope } from "@/lib/hours/ai-report-server";

async function guard() {
  const session = await getAuthSession();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!hasHoursReportsAccess(session.user.role)) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { session };
}

function range(from: unknown, to: unknown) {
  return typeof from === "string" && typeof to === "string" && isValidDateString(from) && isValidDateString(to) && from <= to
    ? { from, to }
    : null;
}

/** GET ?from&to — the latest saved AI report for this range (and the viewer's team scope), or null. */
export async function GET(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  const r = range(req.nextUrl.searchParams.get("from"), req.nextUrl.searchParams.get("to"));
  if (!r) return NextResponse.json({ error: "from and to are required (YYYY-MM-DD)" }, { status: 400 });
  const scope = await hoursTeamScope(g.session.user);
  return NextResponse.json({ report: await latestHoursReport(r.from, r.to, reportScope(scope, g.session.user.id)) });
}

/** POST { from, to, instruction? } — Claude writes a new report for the range; saved and returned. */
export async function POST(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  const body = await req.json().catch(() => ({}));
  const r = range(body.from, body.to);
  if (!r) return NextResponse.json({ error: "from and to are required (YYYY-MM-DD)" }, { status: 400 });
  const instruction = typeof body.instruction === "string" ? body.instruction.slice(0, 500) : null;
  const u = g.session.user;
  const scope = await hoursTeamScope(u);
  try {
    const report = await generateHoursReport({
      ...r,
      teamScope: scope,
      instruction,
      actor: { id: u.id, email: u.email ?? null, name: u.name ?? null },
    });
    return NextResponse.json({ report });
  } catch (e) {
    if (e instanceof HoursReportError) return NextResponse.json({ error: e.message }, { status: 422 });
    console.error("[hours ai-report]", e);
    return NextResponse.json({ error: "The report failed. Try again." }, { status: 500 });
  }
}
