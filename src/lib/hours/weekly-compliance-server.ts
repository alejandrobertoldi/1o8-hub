import { escapeHtml, MONTHLY_REPORT_STAFF_FROM, sendResendEmail } from "@/lib/email";
import { buildInsights } from "@/lib/time-logs/insights";
import { BILLING_TYPES } from "@/lib/time-logs/catalog";
import { leadResolver } from "./team-leads";
import { addDays, groupByArea, groupText, isCompliant, weekLabel, type LeadGroup } from "./weekly-compliance";
import { teamContext } from "./team-areas-server";
import { HOURS_TEAMS } from "./team-areas";

const appUrl = () => (process.env.NEXTAUTH_URL || "https://1o8-hub.vercel.app").replace(/\/$/, "");

/**
 * One week's hours per person, grouped by org chart area (Creative, Web,
 * Paid Media…); each area goes to its head, and the heads to their own lead. `scope` limits it to an admin's team.
 */
export async function weeklyCompliance(monday: string, scope: string[] | null, today = new Date().toISOString().slice(0, 10)) {
  const sunday = addDays(monday, 6);
  // A past week counts every workday; the current one only up to today.
  const asOf = today > sunday ? addDays(sunday, 1) : today;
  const insights = await buildInsights(monday, sunday, asOf, scope ? { userIds: scope } : {});
  const people = insights.compliance;
  const ids = people.map((p) => p.userId);
  const [leadOf, { teamOf, heads }] = await Promise.all([leadResolver(ids), teamContext(ids)]);
  const ptoOf = (name: string) => insights.byPersonBilling?.[name]?.[BILLING_TYPES.pto] ?? 0;
  const rows = people.map((p) => ({
    userId: p.userId,
    name: p.name,
    email: p.email ?? null,
    logged: p.hoursLogged,
    pto: ptoOf(p.name),
    expected: p.expectedHours,
    gap: p.gap,
    shortDays: p.workdaysUnderMinimum,
  }));
  const groups = groupByArea(rows, { order: HOURS_TEAMS, teamOf, headOf: (k) => heads.get(k) ?? null, leadOf });
  return {
    week: monday,
    label: weekLabel(monday),
    complete: today > sunday,
    total: rows.length,
    onTrack: rows.filter(isCompliant).length,
    groups,
  };
}

/** Emails one lead their team's week. Only sends from production. */
export async function emailLead(g: LeadGroup, monday: string, sender: { name: string | null; email: string | null }) {
  if (!g.lead?.email) return { to: null, sent: false, reason: "The lead has no email" };
  const short = g.rows.filter((r) => !isCompliant(r));
  const cell = "padding: 6px 8px; border-bottom: 1px solid #e5e5e2; font-size: 13px;";
  const rowsHtml = g.rows
    .map(
      (r) => `<tr>
        <td style="${cell}">${escapeHtml(r.name)}</td>
        <td style="${cell} text-align: right;">${r.logged}</td>
        <td style="${cell} text-align: right;">${r.expected}</td>
        <td style="${cell} text-align: right; font-weight: 600; color: ${isCompliant(r) ? "#15803d" : "#dc2626"};">${isCompliant(r) ? "On track" : `${r.gap} h short`}</td>
        <td style="${cell} text-align: right;">${r.shortDays || ""}</td>
      </tr>`,
    )
    .join("");
  const link = `${appUrl()}/hours/analytics?tab=compliance&week=${monday}`;
  const subject = short.length
    ? `[1o8 Hub] Hours: ${short.length} on your team missing hours (week of ${weekLabel(monday)})`
    : `[1o8 Hub] Hours: your team is on track (week of ${weekLabel(monday)})`;
  const html = `
    <div style="font-family: Inter, -apple-system, 'Segoe UI', sans-serif; max-width: 620px; margin: 0 auto; color: #2C2B35;">
      <div style="background: #2C2B35; padding: 18px 24px; border-radius: 12px 12px 0 0;">
        <p style="margin: 0; font-size: 18px; font-weight: 700; color: #F7BF1D;">Weekly hours · ${escapeHtml(weekLabel(monday))}</p>
      </div>
      <div style="background: #F4F4F2; padding: 24px; border-radius: 0 0 12px 12px;">
        <p style="margin: 0 0 12px; font-size: 15px; line-height: 1.5;">Hi ${escapeHtml(g.lead.name.split(" ")[0])}, here are the hours for ${escapeHtml(g.key === "leads" ? "the team leads" : `the ${g.label} team`)} last week, against 8 h per workday (holidays excluded, logged PTO counts). ${
          short.length ? "Please follow up with the people missing hours so they log them in the hub." : "Everyone logged their hours. Thank you!"
        }</p>
        <table style="width: 100%; border-collapse: collapse; background: #fff; border-radius: 8px;">
          <thead><tr style="text-align: left; font-size: 11px; text-transform: uppercase; color: #817F8A;">
            <th style="padding: 8px;">Person</th><th style="padding: 8px; text-align: right;">Logged</th><th style="padding: 8px; text-align: right;">Expected</th><th style="padding: 8px; text-align: right;">Status</th><th style="padding: 8px; text-align: right;">Days under 8 h</th>
          </tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <a href="${link}" style="display: inline-block; margin-top: 16px; background: #F7BF1D; color: #2C2B35; font-weight: 600; text-decoration: none; padding: 10px 18px; border-radius: 8px;">Open in the hub</a>
        ${sender.name ? `<p style="margin: 16px 0 0; font-size: 12px; color: #817F8A;">Sent by ${escapeHtml(sender.name)} from the 1o8 Hub.</p>` : ""}
      </div>
    </div>`;
  if (process.env.VERCEL_ENV !== "production") {
    console.info(`[weekly-hours] (not sent outside production) "${subject}" → ${g.lead.email}\n${groupText(g, monday)}`);
    return { to: g.lead.email, sent: false, reason: "Emails only go out from production" };
  }
  const res = await sendResendEmail({
    to: [g.lead.email],
    subject,
    html,
    text: groupText(g, monday),
    from: MONTHLY_REPORT_STAFF_FROM,
    ...(sender.email ? { replyTo: sender.email } : {}),
  });
  return { to: g.lead.email, sent: res.ok, reason: res.ok ? undefined : "The email service refused it" };
}
