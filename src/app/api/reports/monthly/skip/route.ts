export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { hasSuperPowers, isHubStaff } from "@/lib/roles";
import { isPeriod } from "@/lib/client-report/period";
import { deleteReport, existingReport, skipReport, unskipReport } from "@/lib/client-report/skips-server";

const CODE = /^[A-Za-z0-9_-]{1,20}$/;

async function parse(req: NextRequest) {
  const session = await getAuthSession();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  // Same people who generate reports (staff that edit; viewers only read).
  if (!isHubStaff(session.user.role) || session.user.role === "viewer") return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  const body = (await req.json().catch(() => null)) as { code?: unknown; period?: unknown; mode?: unknown; reason?: unknown; deleteReport?: unknown } | null;
  if (typeof body?.code !== "string" || !CODE.test(body.code)) return { error: NextResponse.json({ error: "code is required" }, { status: 400 }) };
  if (!isPeriod(body.period)) return { error: NextResponse.json({ error: "period (YYYY-MM) is required" }, { status: 400 }) };
  return { session, body, code: body.code, period: body.period };
}

/**
 * POST { code, period, mode: "month" | "onward", reason?, deleteReport? } — no report needed for this
 * month (or from it on). A month that already has a report needs deleteReport: true, and only owners /
 * super admins may delete one.
 */
export async function POST(req: NextRequest) {
  const p = await parse(req);
  if ("error" in p) return p.error;
  const report = await existingReport(p.code, p.period);
  if (report) {
    if (!hasSuperPowers(p.session.user.role)) return NextResponse.json({ error: "Only owners can delete a generated report" }, { status: 403 });
    if (p.body?.deleteReport !== true) return NextResponse.json({ error: "This month already has a report; confirm deleting it" }, { status: 409 });
    await deleteReport(report.id);
  }
  const mode = p.body?.mode === "onward" ? "onward" : "month";
  const reason = typeof p.body?.reason === "string" ? p.body.reason : null;
  await skipReport(p.code, p.period, mode, reason, p.session.user.id ?? null);
  return NextResponse.json({ ok: true });
}

/** DELETE { code, period } — the report is needed again from this month on. */
export async function DELETE(req: NextRequest) {
  const p = await parse(req);
  if ("error" in p) return p.error;
  return NextResponse.json({ ok: await unskipReport(p.code, p.period) });
}
