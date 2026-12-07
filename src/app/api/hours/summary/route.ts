import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { hasHoursReportsAccess } from "@/lib/roles";
import { teamWhoLogsTime } from "@/lib/hours/team-loggers";
import { leadResolver } from "@/lib/hours/team-leads";
import { isValidDateString } from "@/lib/hours/validation";
import { summaryRows, categoriesInRange, departmentBreakdownRows } from "@/lib/hours/analytics-queries";
import { hoursTeamScope } from "@/lib/hours/team-scope";

export async function GET(req: NextRequest) {
  const session = await getAuthSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasHoursReportsAccess(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const from = req.nextUrl.searchParams.get("from");
  const to = req.nextUrl.searchParams.get("to");
  if (!from || !to || !isValidDateString(from) || !isValidDateString(to)) {
    return NextResponse.json(
      { error: "from and to are required (YYYY-MM-DD)" },
      { status: 400 }
    );
  }

  const categories = req.nextUrl.searchParams.getAll("category");
  // Admins see their own team; owners / super admins everyone.
  const scope = (await hoursTeamScope(session.user)) ?? undefined;

  const [rows, catRows, breakdownRows, team] = await Promise.all([
    summaryRows(from, to, categories, scope),
    categoriesInRange(from, to, scope),
    departmentBreakdownRows(from, to, categories, scope),
    // Everyone expected to log time, so people with nothing logged show as 0 h.
    teamWhoLogsTime(scope),
  ]);

  const byMemberMap = new Map<
    string,
    { userId: string; name: string | null; email: string; totalHours: number; clients: { clientIdCode: string; hours: number }[] }
  >();
  const byClientMap = new Map<
    string,
    { clientIdCode: string; totalHours: number; members: { userId: string; name: string | null; hours: number }[] }
  >();

  for (const r of rows) {
    const hours = Number(r.totalHours);

    let member = byMemberMap.get(r.userId);
    if (!member) {
      member = { userId: r.userId, name: r.userName, email: r.userEmail, totalHours: 0, clients: [] };
      byMemberMap.set(r.userId, member);
    }
    member.totalHours = Math.round((member.totalHours + hours) * 100) / 100;
    member.clients.push({ clientIdCode: r.clientIdCode, hours });

    let client = byClientMap.get(r.clientIdCode);
    if (!client) {
      client = { clientIdCode: r.clientIdCode, totalHours: 0, members: [] };
      byClientMap.set(r.clientIdCode, client);
    }
    client.totalHours = Math.round((client.totalHours + hours) * 100) / 100;
    client.members.push({ userId: r.userId, name: r.userName, hours });
  }

  const byMember = [...byMemberMap.values()]
    .map((m) => ({ ...m, clients: m.clients.sort((a, b) => b.hours - a.hours) }))
    .sort((a, b) => b.totalHours - a.totalHours);
  const byClient = [...byClientMap.values()]
    .map((c) => ({ ...c, members: c.members.sort((a, b) => b.hours - a.hours) }))
    .sort((a, b) => b.totalHours - a.totalHours);

  // Teams: everyone (with hours or expected to log) under their lead.
  const everyone = [...new Set([...byMember.map((m) => m.userId), ...team.map((t) => t.userId)])];
  const leadOf = await leadResolver(everyone);
  const teamMap = new Map<string, { key: string; label: string; userIds: string[] }>();
  for (const id of everyone) {
    const lead = leadOf(id);
    const key = lead?.id ?? "none";
    const t = teamMap.get(key) ?? { key, label: lead ? `${lead.name}'s team` : "No lead", userIds: [] };
    t.userIds.push(id);
    teamMap.set(key, t);
  }
  const teams = [...teamMap.values()].sort((a, b) => (a.key === "none" ? 1 : b.key === "none" ? -1 : a.label.localeCompare(b.label)));

  return NextResponse.json({
    teams,
    team: team.map((t) => ({ userId: t.userId, name: t.name, email: t.email ?? "" })),
    byMember,
    byClient,
    categories: catRows.map((c) => c.category).filter((c): c is string => c !== null),
    departmentBreakdown: {
      rows: breakdownRows.map((r) => ({
        userId: r.userId,
        clientIdCode: r.clientIdCode,
        userName: r.userName,
        userEmail: r.userEmail,
        category: r.category,
        hours: Math.round(Number(r.totalHours) * 100) / 100,
        entries: Number(r.entryCount),
      })),
    },
  });
}
