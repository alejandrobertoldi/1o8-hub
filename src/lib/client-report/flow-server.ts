import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { loadSkips } from "./skips-server";
import { skipFor } from "./skips";
import { db } from "@/lib/db";
import { aac, clientReportEvents, clientReports, users, type ClientReportRow } from "@/lib/db/schema";
import { escapeHtml, MONTHLY_REPORT_STAFF_FROM, sendResendEmail } from "@/lib/email";
import { hasSuperPowers } from "@/lib/roles";
import {
  actionsFor,
  canAct,
  canEditReport,
  holdersFor,
  isReportStatus,
  resolveFlowTeam,
  ROLE_LABEL,
  STATUS_LABEL,
  type FlowAction,
  type FlowTeam,
  type FlowUserRow,
  type FlowViewer,
  type ReportStatus,
} from "./flow";
import { periodLabel } from "./period";

export type FlowSession = { user: { id?: string | null; name?: string | null; email?: string | null; role?: string | null } };

export const viewerOf = (session: FlowSession): FlowViewer => ({ id: session.user.id ?? null, superPowers: hasSuperPowers(session.user.role) });
export const statusOf = (row: Pick<ClientReportRow, "status">): ReportStatus => (isReportStatus(row.status) ? row.status : "draft");

async function staffRows(): Promise<FlowUserRow[]> {
  return db.select({ id: users.id, name: users.name, email: users.email, role: users.role, employmentStatus: users.employmentStatus }).from(users);
}

async function clientRaw(code: string) {
  const [c] = await db
    .select({ name: aac.clientName, raw: aac.rawData })
    .from(aac)
    .where(eq(sql`upper(${aac.clientIdCode})`, code.toUpperCase()))
    .limit(1);
  const raw = typeof c?.raw === "string" ? JSON.parse(c.raw) : (c?.raw ?? {});
  return { name: c?.name ?? code, raw: raw as Record<string, string> };
}

/** The client's reviewers (PM, AM, ES) as hub users. */
export async function teamFor(code: string): Promise<{ team: FlowTeam; clientName: string }> {
  const [client, rows] = await Promise.all([clientRaw(code), staffRows()]);
  return { team: resolveFlowTeam(client.raw, rows), clientName: client.name };
}

/** Every active client's reviewers, for the reports list and My Dashboard. */
export async function teamsByCode(): Promise<Map<string, FlowTeam>> {
  const [clients, rows] = await Promise.all([db.select({ code: aac.clientIdCode, raw: aac.rawData }).from(aac), staffRows()]);
  const out = new Map<string, FlowTeam>();
  for (const c of clients) {
    const raw = typeof c.raw === "string" ? JSON.parse(c.raw) : (c.raw ?? {});
    out.set(c.code.toUpperCase(), resolveFlowTeam(raw as Record<string, string>, rows));
  }
  return out;
}

/** May this person change the report's text or numbers right now? */
export async function canEditRow(row: ClientReportRow, session: FlowSession) {
  const { team } = await teamFor(row.clientIdCode);
  return canEditReport(statusOf(row), team, viewerOf(session));
}

/** The person's name as the hub knows it (sessions don't always carry one). */
async function actorName(session: FlowSession | null): Promise<string | null> {
  if (!session) return null;
  if (session.user.name) return session.user.name;
  if (session.user.id) {
    const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, session.user.id)).limit(1);
    if (u?.name) return u.name;
  }
  return session.user.email ?? null;
}

export async function logEvent(
  reportId: string,
  e: { action: string; from?: string | null; to?: string | null; note?: string | null },
  session: FlowSession | null,
) {
  try {
    await db.insert(clientReportEvents).values({
      reportId,
      action: e.action,
      fromStatus: e.from ?? null,
      toStatus: e.to ?? null,
      note: e.note ?? null,
      actorId: session?.user.id ?? null,
      actorName: await actorName(session),
    });
  } catch (err) {
    // History is best-effort until the table is pushed to prod; it must not block the work.
    console.error("[client-report] log event", err);
  }
}

export async function eventsFor(reportId: string) {
  try {
    return await db.select().from(clientReportEvents).where(eq(clientReportEvents.reportId, reportId)).orderBy(asc(clientReportEvents.createdAt));
  } catch (err) {
    console.error("[client-report] events", err);
    return [];
  }
}

const appUrl = () => (process.env.NEXTAUTH_URL || "https://1o8-hub.vercel.app").replace(/\/$/, "");

/**
 * Emails whoever the report now waits on. Best-effort, and only from
 * production: local and preview runs log the email instead, so testing never
 * pings real colleagues.
 */
export async function notifyHolders(
  row: Pick<ClientReportRow, "clientIdCode" | "period">,
  status: ReportStatus,
  team: FlowTeam,
  clientName: string,
  ctx: { actorName: string | null; action: FlowAction | "generated"; note?: string | null },
): Promise<{ to: string[]; sent: boolean }> {
  const holders = holdersFor(status, team);
  const to = [...new Set((holders?.people ?? []).map((p) => p.email).filter((e): e is string => !!e))];
  if (!holders || !to.length) return { to: [], sent: false };
  const month = periodLabel(row.period);
  const link = `${appUrl()}/reports/monthly/${encodeURIComponent(row.clientIdCode)}/${row.period}`;
  const who = escapeHtml(ctx.actorName ?? "Someone");
  const intro =
    ctx.action === "generated"
      ? `The ${month} report for ${escapeHtml(clientName)} is ready for your review.`
      : ctx.action === "send_back"
        ? `${who} sent the ${month} report for ${escapeHtml(clientName)} back to you.`
        : ctx.action === "reopen"
          ? `${who} reopened the ${month} report for ${escapeHtml(clientName)}.`
          : status === "approved"
            ? `${who} approved the ${month} report for ${escapeHtml(clientName)}. It's ready to send to the client.`
            : `${who} approved the ${month} report for ${escapeHtml(clientName)}. It's your turn to review it.`;
  const subject =
    status === "approved"
      ? `[1o8 Hub] ${clientName} ${month} report approved`
      : ctx.action === "send_back"
        ? `[1o8 Hub] ${clientName} ${month} report sent back to you`
        : `[1o8 Hub] ${clientName} ${month} report: your review (${ROLE_LABEL[holders.role]})`;
  const html = `
    <div style="font-family: Inter, -apple-system, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; color: #2C2B35;">
      <div style="background: #2C2B35; padding: 18px 24px; border-radius: 12px 12px 0 0;">
        <p style="margin: 0; font-size: 18px; font-weight: 700; color: #F7BF1D;">Monthly report · ${escapeHtml(STATUS_LABEL[status])}</p>
      </div>
      <div style="background: #F4F4F2; padding: 24px; border-radius: 0 0 12px 12px;">
        <p style="margin: 0 0 12px; font-size: 15px; line-height: 1.5;">${intro}</p>
        ${ctx.note ? `<div style="background: #fff; border-left: 3px solid #F7BF1D; padding: 12px 14px; margin: 0 0 16px; font-size: 14px; white-space: pre-wrap;">${escapeHtml(ctx.note)}</div>` : ""}
        <a href="${link}" style="display: inline-block; background: #F7BF1D; color: #2C2B35; font-weight: 600; text-decoration: none; padding: 10px 18px; border-radius: 8px;">Open the report</a>
      </div>
    </div>`;
  if (process.env.VERCEL_ENV !== "production") {
    console.info(`[client-report] (not sent outside production) "${subject}" → ${to.join(", ")}`);
    return { to, sent: false };
  }
  const res = await sendResendEmail({ to, subject, html, from: MONTHLY_REPORT_STAFF_FROM });
  if (!res.ok) console.warn("[client-report] notify failed", res.error);
  return { to, sent: res.ok };
}

export class FlowError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** Approves, sends back or reopens a report, logs it and emails the next person. */
export async function applyAction(row: ClientReportRow, action: FlowAction, note: string | null, session: FlowSession) {
  const { team, clientName } = await teamFor(row.clientIdCode);
  const from = statusOf(row);
  if (!canAct(from, team, viewerOf(session))) throw new FlowError("This step is waiting on someone else.", 403);
  const option = actionsFor(from, team).find((a) => a.action === action);
  if (!option) throw new FlowError(`Can't ${action.replace("_", " ")} a report in ${STATUS_LABEL[from]}.`, 409);
  if (option.needsNote && !note) throw new FlowError("Add a note saying what needs to change.");

  const updated = await db
    .update(clientReports)
    .set({ status: option.to, updatedAt: new Date() })
    .where(and(eq(clientReports.id, row.id), eq(clientReports.status, row.status)))
    .returning({ id: clientReports.id });
  if (!updated.length) throw new FlowError("Someone else just moved this report. Reload the page.", 409);

  await logEvent(row.id, { action, from, to: option.to, note }, session);
  const notified = await notifyHolders(row, option.to, team, clientName, { actorName: await actorName(session), action, note });
  return { status: option.to, notified: notified.to, emailed: notified.sent };
}

/**
 * Reports waiting on this person's review (for My Dashboard), newest month
 * first. Approved reports join once sending from the hub exists (phase 4).
 */
export async function reportsWaitingOn(userId: string) {
  const rows = await db
    .select({ id: clientReports.id, code: clientReports.clientIdCode, period: clientReports.period, status: clientReports.status, updatedAt: clientReports.updatedAt })
    .from(clientReports)
    // Approved reports wait on the AM to send them to the client.
    .where(inArray(clientReports.status, ["draft", "am_review", "es_review", "approved"]));
  if (!rows.length) return [];
  const teams = await teamsByCode();
  return rows
    .filter((r) => {
      const team = teams.get(r.code.toUpperCase());
      return team && holdersFor(statusOf(r), team)?.people.some((p) => p.userIds.includes(userId));
    })
    .map((r) => ({ ...r, status: statusOf(r) }))
    .sort((a, b) => b.period.localeCompare(a.period) || a.code.localeCompare(b.code));
}

/**
 * Active clients whose report for `period` hasn't been generated yet and
 * whose first step (PM, else AM, else ES) is this person: the reminder to
 * generate it, until generating is automatic.
 */
export async function reportsToGenerate(userId: string, period: string) {
  const [clients, existing, teams, skips] = await Promise.all([
    db.select({ code: aac.clientIdCode, name: aac.clientName, status: aac.clientStatus }).from(aac),
    db.select({ code: clientReports.clientIdCode }).from(clientReports).where(eq(clientReports.period, period)),
    teamsByCode(),
    loadSkips(),
  ]);
  const done = new Set(existing.map((r) => r.code.toUpperCase()));
  return clients
    .filter((c) => (c.status ?? "").toLowerCase() === "active" && c.code.toUpperCase() !== "1O8" && !done.has(c.code.toUpperCase()))
    // "No report needed" this month: no reminder.
    .filter((c) => !skipFor(skips, c.code, period))
    .filter((c) => {
      const team = teams.get(c.code.toUpperCase());
      return team && holdersFor("draft", team)?.people.some((p) => p.userIds.includes(userId));
    })
    .map((c) => ({ code: c.code, name: c.name ?? c.code, period }))
    .sort((a, b) => a.code.localeCompare(b.code));
}
