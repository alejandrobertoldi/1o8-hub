export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { canReadReports } from "@/lib/client-report/access";
import { actionsFor, canAct, canEditReport, holdersFor, REVIEW_STEPS, ROLE_LABEL, STATUS_LABEL, type FlowAction } from "@/lib/client-report/flow";
import { applyAction, eventsFor, FlowError, statusOf, teamFor, viewerOf } from "@/lib/client-report/flow-server";
import { getReport } from "@/lib/client-report/load";
import { isPeriod } from "@/lib/client-report/period";

type Ctx = { params: Promise<{ code: string; period: string }> };

async function load(ctx: Ctx) {
  const session = await getAuthSession();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!canReadReports(session.user.role)) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  const { code, period } = await ctx.params;
  if (!isPeriod(period)) return { error: NextResponse.json({ error: "Bad period" }, { status: 400 }) };
  const row = await getReport(code, period);
  if (!row) return { error: NextResponse.json({ error: "Not generated yet" }, { status: 404 }) };
  return { session, row };
}

/** GET — where the report is in PM → AM → ES review, who it waits on, what this person can do, and its history. */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const r = await load(ctx);
  if ("error" in r) return r.error;
  const { team } = await teamFor(r.row.clientIdCode);
  const status = statusOf(r.row);
  const viewer = viewerOf(r.session);
  const order = ["draft", "am_review", "es_review", "approved", "sent"];
  const at = order.indexOf(status);
  const holders = holdersFor(status, team);
  const may = canAct(status, team, viewer);
  return NextResponse.json({
    status,
    statusLabel: STATUS_LABEL[status],
    steps: [
      ...REVIEW_STEPS.map((s) => ({
        key: s.status,
        label: STATUS_LABEL[s.status],
        role: ROLE_LABEL[s.role],
        people: team[s.role].map((p) => ({ name: p.name, hasUser: p.userIds.length > 0 })),
        state: !team[s.role].length && s.status !== "draft" ? "skipped" : order.indexOf(s.status) < at ? "done" : s.status === status ? "current" : "upcoming",
      })),
      { key: "approved", label: "Approved", role: "Ready to send", people: [], state: at > 3 ? "done" : status === "approved" ? "current" : "upcoming" },
    ],
    waitingOn: holders ? { role: ROLE_LABEL[holders.role], people: holders.people.map((p) => p.name) } : null,
    canAct: may,
    canEdit: canEditReport(status, team, viewer),
    actions: may ? actionsFor(status, team) : [],
    events: (await eventsFor(r.row.id)).map((e) => ({
      id: e.id,
      action: e.action,
      from: e.fromStatus,
      to: e.toStatus,
      note: e.note,
      actor: e.actorName,
      at: e.createdAt.toISOString(),
    })),
  });
}

/** POST { action: "approve" | "send_back" | "reopen", note? } — moves the report and emails the next person. */
export async function POST(req: NextRequest, ctx: Ctx) {
  const r = await load(ctx);
  if ("error" in r) return r.error;
  const body = (await req.json().catch(() => null)) as { action?: unknown; note?: unknown } | null;
  const action = body?.action;
  if (action !== "approve" && action !== "send_back" && action !== "reopen") return NextResponse.json({ error: "action is required" }, { status: 400 });
  const note = typeof body?.note === "string" && body.note.trim() ? body.note.trim().slice(0, 2000) : null;
  try {
    return NextResponse.json(await applyAction(r.row, action as FlowAction, note, r.session));
  } catch (e) {
    if (e instanceof FlowError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[client-report] flow", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
