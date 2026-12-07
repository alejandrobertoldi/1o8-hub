import { normName } from "@/lib/sales-summary-header";

/**
 * Approval flow for client monthly reports (spec 2026-11-23, phase 3):
 * PM review → AM review → ES review → approved (→ sent, phase 4).
 * "draft" is the PM's step: the report waits on the Project Manager from the
 * moment it's generated. Pure logic only; the server side lives in flow-server.ts.
 */
export const REPORT_STATUSES = ["draft", "am_review", "es_review", "approved", "sent"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export const isReportStatus = (v: unknown): v is ReportStatus => typeof v === "string" && (REPORT_STATUSES as readonly string[]).includes(v);

export type FlowRole = "pm" | "am" | "es";
export const ROLE_LABEL: Record<FlowRole, string> = { pm: "Project Manager", am: "Account Manager", es: "Executive Strategist" };
export const ROLE_SHORT: Record<FlowRole, string> = { pm: "PM", am: "AM", es: "ES" };

/** The client's AAC team fields behind each role. */
export const ROLE_FIELDS: Record<FlowRole, string[]> = {
  pm: ["ProjectManager_MF", "ProjectManager2_1o8"],
  am: ["AccountManager_MF"],
  es: ["ExecutiveStrategist_MF"],
};

/** The review steps in order, with the role that holds each. */
export const REVIEW_STEPS: { status: ReportStatus; role: FlowRole }[] = [
  { status: "draft", role: "pm" },
  { status: "am_review", role: "am" },
  { status: "es_review", role: "es" },
];

export const STATUS_LABEL: Record<ReportStatus, string> = {
  draft: "PM review",
  am_review: "AM review",
  es_review: "ES review",
  approved: "Approved",
  sent: "Sent",
};

export type FlowPerson = { name: string; userIds: string[]; email: string | null };
export type FlowTeam = Record<FlowRole, FlowPerson[]>;
export type FlowUserRow = { id: string; name: string | null; email: string | null; role: string | null; employmentStatus?: string | null };

const STAFF_ROLES = new Set(["owner", "super_admin", "admin", "editor", "viewer"]);

/** Prefer the 1o8 address, then MarketFoundry, then whatever the person has. */
function pickEmail(rows: FlowUserRow[]): string | null {
  const emails = rows.map((r) => r.email?.toLowerCase()).filter((e): e is string => !!e);
  return emails.find((e) => e.endsWith("@1o8.agency")) ?? emails.find((e) => e.endsWith("@marketfoundry.agency")) ?? emails[0] ?? null;
}

/**
 * The client's reviewers, from its AAC team fields (stored as names) matched
 * to active hub staff by name. A name nobody in the hub matches still shows,
 * with no user ids, so the step reads "waiting on Jane Doe (no hub user)".
 */
export function resolveFlowTeam(raw: Record<string, string>, users: FlowUserRow[]): FlowTeam {
  const byName = new Map<string, FlowUserRow[]>();
  for (const u of users) {
    if (!u.name || !STAFF_ROLES.has(u.role ?? "") || (u.employmentStatus && u.employmentStatus !== "active")) continue;
    const k = normName(u.name);
    byName.set(k, [...(byName.get(k) ?? []), u]);
  }
  const team = { pm: [], am: [], es: [] } as FlowTeam;
  for (const role of Object.keys(ROLE_FIELDS) as FlowRole[]) {
    const seen = new Set<string>();
    for (const field of ROLE_FIELDS[role]) {
      for (const name of (raw[field] ?? "").split(/[,;/]/).map((s) => s.trim()).filter(Boolean)) {
        const k = normName(name);
        if (seen.has(k)) continue;
        seen.add(k);
        const rows = byName.get(k) ?? [];
        team[role].push({ name: rows[0]?.name?.trim() || name, userIds: rows.map((r) => r.id), email: pickEmail(rows) });
      }
    }
  }
  return team;
}

const staffed = (team: FlowTeam, role: FlowRole) => team[role].length > 0;

/** The next step after `status`, skipping roles the client has nobody in; "approved" after the last. */
export function nextStatus(status: ReportStatus, team: FlowTeam): ReportStatus | null {
  const i = REVIEW_STEPS.findIndex((s) => s.status === status);
  if (i < 0) return null;
  return REVIEW_STEPS.slice(i + 1).find((s) => staffed(team, s.role))?.status ?? "approved";
}

/** The step a send-back goes to: the closest earlier staffed step, else the PM step. */
export function previousStatus(status: ReportStatus, team: FlowTeam): ReportStatus | null {
  const i = REVIEW_STEPS.findIndex((s) => s.status === status);
  if (i <= 0) return null;
  return [...REVIEW_STEPS.slice(0, i)].reverse().find((s) => staffed(team, s.role))?.status ?? "draft";
}

/**
 * Who the report is waiting on. A step whose role is empty falls to the next
 * staffed role (no PM → the AM writes it). Once approved, the AM sends it.
 */
export function holdersFor(status: ReportStatus, team: FlowTeam): { role: FlowRole; people: FlowPerson[] } | null {
  const order: FlowRole[] =
    status === "draft" ? ["pm", "am", "es"] : status === "am_review" ? ["am", "es"] : status === "es_review" ? ["es"] : status === "approved" ? ["am", "es", "pm"] : [];
  const role = order.find((r) => staffed(team, r));
  return role ? { role, people: team[role] } : null;
}

export type FlowViewer = { id: string | null; superPowers: boolean };

/** True when this person may act on the report now (the step's holder, or an owner / super admin). */
export function canAct(status: ReportStatus, team: FlowTeam, viewer: FlowViewer): boolean {
  if (status === "sent") return false;
  if (viewer.superPowers) return true;
  const h = holdersFor(status, team);
  return !!viewer.id && !!h && h.people.some((p) => p.userIds.includes(viewer.id!));
}

/** Text and numbers can change only while the report is in review, by whoever may act on it. */
export const canEditReport = (status: ReportStatus, team: FlowTeam, viewer: FlowViewer) =>
  (status === "draft" || status === "am_review" || status === "es_review") && canAct(status, team, viewer);

export type FlowAction = "approve" | "send_back" | "reopen";
export type FlowActionOption = { action: FlowAction; to: ReportStatus; label: string; needsNote: boolean };

/** The buttons for the report's current step. */
export function actionsFor(status: ReportStatus, team: FlowTeam): FlowActionOption[] {
  const out: FlowActionOption[] = [];
  if (status === "draft" || status === "am_review" || status === "es_review") {
    const next = nextStatus(status, team)!;
    const nextRole = REVIEW_STEPS.find((s) => s.status === next)?.role;
    out.push({ action: "approve", to: next, label: nextRole ? `Approve, send to ${ROLE_SHORT[nextRole]}` : "Approve", needsNote: false });
    const back = previousStatus(status, team);
    if (back) {
      const backRole = REVIEW_STEPS.find((s) => s.status === back)!.role;
      out.push({ action: "send_back", to: back, label: `Send back to ${ROLE_SHORT[backRole]}`, needsNote: true });
    }
  } else if (status === "approved") {
    const back = [...REVIEW_STEPS].reverse().find((s) => staffed(team, s.role))?.status ?? "draft";
    out.push({ action: "reopen", to: back, label: "Reopen for changes", needsNote: true });
  }
  return out;
}

export const EVENT_LABEL: Record<string, string> = {
  generated: "Generated the report",
  refreshed: "Refreshed the numbers",
  approve: "Approved",
  send_back: "Sent it back",
  reopen: "Reopened it",
};

/** Day of the following month a report should be sent to the client by. */
export const REPORT_DUE_DAY = 10;

/** The date ("YYYY-MM-DD") a month's report should be done by: the 10th of the next month. */
export function reportDueOn(period: string): string {
  const [y, m] = period.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return `${next}-${String(REPORT_DUE_DAY).padStart(2, "0")}`;
}

/** No PM, AM or ES on the client: nobody is asked to write or review its report. */
export const teamIsEmpty = (team: FlowTeam | undefined) => !team || (!team.pm.length && !team.am.length && !team.es.length);
