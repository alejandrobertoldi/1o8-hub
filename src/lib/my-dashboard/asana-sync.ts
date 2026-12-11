import { and, eq, isNull, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { aac, asanaTasks, asanaSyncState } from "@/lib/db/schema";
import { asanaFetch } from "@/lib/onboarding/create-asana-project";
import {
  mapAsanaTask,
  clientProjectOf,
  ASANA_COMPLETED_WINDOW_DAYS,
  ASANA_OPT_FIELDS,
  ASANA_REPORTING_PROJECT_GID,
  type AsanaApiTask,
  type AsanaTaskRow,
} from "./asana-map";

/** 393 open tasks on 2026-10-07 ⇒ 4 pages. 50 pages = 5,000 open tasks: past that, something is wrong. */
const MAX_PAGES = 50;

export interface AsanaSyncDeps {
  fetchPage(offset: string | null): Promise<{ data: AsanaApiTask[]; nextOffset: string | null }>;
  upsert(rows: AsanaTaskRow[]): Promise<void>;
  /** Mark every stored open row whose gid is NOT in `openGids` as completed. Returns rows changed. */
  closeMissing(openGids: string[]): Promise<number>;
  /** AAC client codes; enables 1o8-style bare-code matching ("KSS | …") in mapAsanaTask. */
  knownClientCodes?(): Promise<ReadonlySet<string>>;
  /** Fill aac.asana_project_gid for clients that have none (never overwrites). Returns clients linked. */
  linkClientProjects?(projects: Map<string, string>): Promise<number>;
}

export async function runAsanaSync(deps: AsanaSyncDeps): Promise<{ open: number; pages: number; closed: number; linked: number }> {
  const seen: string[] = [];
  let openCount = 0;
  let offset: string | null = null;
  let pages = 0;
  const knownCodes = deps.knownClientCodes ? await deps.knownClientCodes() : undefined;
  // code → project gid → tasks seen there; a client's project is the one most of its tasks live in.
  const projectVotes = new Map<string, Map<string, number>>();
  do {
    if (pages >= MAX_PAGES) throw new Error(`Asana sync hit the page cap (${MAX_PAGES}); refusing to close out`);
    const page = await deps.fetchPage(offset);
    pages++;
    const rows = page.data.map((t) => mapAsanaTask(t, knownCodes));
    for (const t of page.data) {
      const p = clientProjectOf(t, knownCodes);
      if (!p) continue;
      const votes = projectVotes.get(p.code) ?? new Map<string, number>();
      votes.set(p.gid, (votes.get(p.gid) ?? 0) + 1);
      projectVotes.set(p.code, votes);
    }
    if (rows.length) await deps.upsert(rows);
    seen.push(...rows.map((r) => r.gid));
    openCount += rows.filter((r) => !r.completed).length;
    offset = page.nextOffset;
  } while (offset);

  // An empty run is far more likely an outage/permission change than a team with zero open tasks.
  if (seen.length === 0) throw new Error("Asana returned zero open tasks; refusing to mark everything completed");
  const closed = await deps.closeMissing(seen);
  const projects = new Map([...projectVotes].map(([code, votes]) => [code, [...votes].sort((a, b) => b[1] - a[1])[0][0]]));
  const linked = deps.linkClientProjects && projects.size ? await deps.linkClientProjects(projects) : 0;
  // `seen` also holds recently completed tasks (completed_since window); report open ones only.
  return { open: openCount, pages, closed, linked };
}

export function dbAsanaSyncDeps(): AsanaSyncDeps {
  return {
    async fetchPage(offset) {
      const params = new URLSearchParams({
        project: ASANA_REPORTING_PROJECT_GID,
        // Incomplete tasks + tasks completed in the last N days: time can still be
        // logged against recently finished work (Time Tracking 2.0 rule).
        completed_since: new Date(Date.now() - ASANA_COMPLETED_WINDOW_DAYS * 86_400_000).toISOString(),
        limit: "100",
        opt_fields: ASANA_OPT_FIELDS,
      });
      if (offset) params.set("offset", offset);
      const json = (await asanaFetch(`/tasks?${params}`)) as { data: AsanaApiTask[]; next_page: { offset: string } | null };
      return { data: json.data, nextOffset: json.next_page?.offset ?? null };
    },
    async upsert(rows) {
      const now = new Date();
      await db
        .insert(asanaTasks)
        .values(rows.map((r) => ({ ...r, syncedAt: now })))
        .onConflictDoUpdate({
          target: asanaTasks.gid,
          set: {
            name: sql`excluded.name`, assigneeEmail: sql`excluded.assignee_email`, assigneeName: sql`excluded.assignee_name`,
            dueOn: sql`excluded.due_on`, completed: sql`excluded.completed`, clientIdCode: sql`excluded.client_id_code`,
            originProjectName: sql`excluded.origin_project_name`, taskStatus: sql`excluded.task_status`,
            priority: sql`excluded.priority`, permalinkUrl: sql`excluded.permalink_url`,
            asanaModifiedAt: sql`excluded.asana_modified_at`, syncedAt: sql`excluded.synced_at`,
            internalId: sql`excluded.internal_id`, serviceTags: sql`excluded.service_tags`,
            projectNames: sql`excluded.project_names`, completedAt: sql`excluded.completed_at`,
            goLiveDate: sql`excluded.go_live_date`,
          },
        });
    },
    async knownClientCodes() {
      const rows = await db.select({ code: aac.clientIdCode }).from(aac);
      return new Set(rows.map((r) => r.code));
    },
    async linkClientProjects(projects) {
      let linked = 0;
      for (const [code, gid] of projects) {
        const res = await db
          .update(aac)
          .set({ asanaProjectGid: gid })
          .where(and(eq(aac.clientIdCode, code), or(isNull(aac.asanaProjectGid), eq(aac.asanaProjectGid, ""))))
          .returning({ code: aac.clientIdCode });
        linked += res.length;
      }
      return linked;
    },
    async closeMissing(openGids) {
      const res = await db
        .update(asanaTasks)
        .set({ completed: true, syncedAt: new Date() })
        .where(and(eq(asanaTasks.completed, false), notInArray(asanaTasks.gid, openGids)))
        .returning({ gid: asanaTasks.gid });
      return res.length;
    },
  };
}

export async function recordSyncState(result: { ok: true; open: number } | { ok: false; error: string }): Promise<void> {
  const now = new Date();
  const values = result.ok
    ? { id: 1, lastAttemptAt: now, lastSuccessAt: now, lastError: null, openCount: result.open }
    : { id: 1, lastAttemptAt: now, lastError: result.error.slice(0, 2000) };
  await db.insert(asanaSyncState).values(values).onConflictDoUpdate({ target: asanaSyncState.id, set: values });
}

/** Anyone on the team may run the Asana sync by hand once per hour (shared across all users). */
export const MANUAL_SYNC_COOLDOWN_MIN = 60;
/** After a failed run, the button opens again sooner so a fix can be checked. */
export const MANUAL_SYNC_RETRY_MIN = 10;

/** When the next manual sync is allowed, from the last attempt (any source: cron, admin, button). */
export function nextManualSyncAt(s: { lastAttemptAt: Date | null; lastSuccessAt: Date | null; lastError: string | null }): Date | null {
  if (!s.lastAttemptAt) return null;
  const failed = !!s.lastError && (!s.lastSuccessAt || s.lastSuccessAt < s.lastAttemptAt);
  return new Date(s.lastAttemptAt.getTime() + (failed ? MANUAL_SYNC_RETRY_MIN : MANUAL_SYNC_COOLDOWN_MIN) * 60_000);
}

/**
 * Atomically claims the shared manual-sync slot: stamps last_attempt_at only if
 * the cooldown has passed, so two people pressing at once can't both run it.
 * Returns null when claimed, or the time the next sync is allowed.
 */
export async function claimManualSync(): Promise<Date | null> {
  const claimed = await db.execute(sql`
    INSERT INTO asana_sync_state (id, last_attempt_at) VALUES (1, now())
    ON CONFLICT (id) DO UPDATE SET last_attempt_at = now()
    WHERE asana_sync_state.last_attempt_at IS NULL
       OR asana_sync_state.last_attempt_at < now() - make_interval(mins => CASE
            WHEN asana_sync_state.last_error IS NOT NULL
             AND (asana_sync_state.last_success_at IS NULL OR asana_sync_state.last_success_at < asana_sync_state.last_attempt_at)
            THEN ${MANUAL_SYNC_RETRY_MIN}::int ELSE ${MANUAL_SYNC_COOLDOWN_MIN}::int END)
    RETURNING id`);
  if (claimed.length) return null;
  const [row] = await db.select().from(asanaSyncState).where(eq(asanaSyncState.id, 1)).limit(1);
  return (row && nextManualSyncAt(row)) ?? new Date(Date.now() + MANUAL_SYNC_COOLDOWN_MIN * 60_000);
}
