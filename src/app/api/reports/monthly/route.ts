export const runtime = "nodejs";
export const maxDuration = 300;

import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { hasSuperPowers, isHubStaff } from "@/lib/roles";
import { generateReport, getReport, listReports } from "@/lib/client-report/load";
import { canEditRow, logEvent, notifyHolders, statusOf, teamFor } from "@/lib/client-report/flow-server";
import { isPeriod } from "@/lib/client-report/period";

/** Generating needs a hub staff role that edits (viewers only read). */
const canGenerate = (role: string | undefined) => isHubStaff(role) && role !== "viewer";

/** GET ?period=YYYY-MM — every active client with its data sources and report for the month. */
export async function GET(req: NextRequest) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isHubStaff(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const period = req.nextUrl.searchParams.get("period");
  if (!isPeriod(period)) return NextResponse.json({ error: "period (YYYY-MM) is required" }, { status: 400 });
  return NextResponse.json({ period, clients: await listReports(period, session.user.id ?? null), canGenerate: canGenerate(session.user.role), superPowers: hasSuperPowers(session.user.role) });
}

/**
 * POST { period, code } — builds (or rebuilds) one client's report numbers.
 * POST { period, codes: [...] } — several, one after another.
 */
export async function POST(req: NextRequest) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canGenerate(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { period?: unknown; code?: unknown; codes?: unknown } | null;
  const period = body?.period;
  if (!isPeriod(period)) return NextResponse.json({ error: "period (YYYY-MM) is required" }, { status: 400 });
  const codes = (Array.isArray(body?.codes) ? body.codes : [body?.code]).filter((c): c is string => typeof c === "string" && /^[A-Za-z0-9_-]{1,20}$/.test(c));
  if (!codes.length) return NextResponse.json({ error: "code is required" }, { status: 400 });

  const results: { code: string; ok: boolean; error?: string }[] = [];
  for (const code of codes) {
    try {
      const existing = await getReport(code, period);
      if (existing && !(await canEditRow(existing, session))) {
        const locked = ["approved", "sent"].includes(statusOf(existing));
        results.push({ code, ok: false, error: locked ? "Approved reports are locked; reopen it first" : "Only the person at this review step can refresh it" });
        continue;
      }
      const row = await generateReport(code, period, session.user.id ?? null);
      if (!row) {
        results.push({ code, ok: false, error: "Client not found" });
        continue;
      }
      await logEvent(row.id, { action: existing ? "refreshed" : "generated", to: existing ? null : statusOf(row) }, session);
      if (!existing) {
        const { team, clientName } = await teamFor(row.clientIdCode);
        await notifyHolders(row, statusOf(row), team, clientName, { actorName: null, action: "generated" });
      }
      results.push({ code, ok: true });
    } catch (e) {
      console.error("[client-report] generate", code, period, e);
      results.push({ code, ok: false, error: e instanceof Error ? e.message : "Failed" });
    }
  }
  const failed = results.filter((r) => !r.ok);
  const status = failed.length < results.length ? 200 : failed.some((r) => /locked|review step/.test(r.error ?? "")) ? 403 : 500;
  return NextResponse.json({ results, error: failed.length ? failed.map((r) => `${r.code}: ${r.error}`).join("; ") : undefined }, { status });
}
