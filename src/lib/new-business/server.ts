import { and, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  newBusinessActivity,
  newBusinessOpportunities,
  newBusinessStageHistory,
  timeLogs,
  users,
  type NewBusinessOpportunity,
} from "@/lib/db/schema";
import { ASANA_COMPLETED_WINDOW_DAYS } from "@/lib/my-dashboard/asana-map";
import { INTERNAL_CLIENT_CODE } from "@/lib/time-logs/catalog";
import {
  activitySummary,
  changedFields,
  dealProbability,
  firstYearValue,
  isClosedStage,
  normalizeSource,
  normalizeStage,
  pitchProjectNumber,
  type BusinessUnit,
  type OpportunityValues,
  type OpportunityView,
  type ActivityChange,
  type QuoteSummary,
  type ServiceFees,
  type ValueSource,
} from ".";
import { quotesByDeal } from "./quotes-server";

const num = (v: string | null) => (v == null ? null : Number(v));
const money = (v: number | null | undefined) => (v == null ? null : String(v));

/** DB columns for a set of deal values (numbers as numeric strings). */
function toRow(v: Partial<OpportunityValues>) {
  const { monthlyFee, oneTimeFee, probabilityOverride, ...rest } = v;
  return {
    ...rest,
    ...(monthlyFee !== undefined ? { monthlyFee: money(monthlyFee) } : {}),
    ...(oneTimeFee !== undefined ? { oneTimeFee: money(oneTimeFee) } : {}),
    ...(probabilityOverride !== undefined
      ? { probabilityOverride: money(probabilityOverride) }
      : {}),
  };
}

/** A row as the board sees it. Beta rows with only `value` read it as a monthly or one-time fee. */
export function toView(
  o: NewBusinessOpportunity,
  extra: {
    ownerName: string | null;
    hours: number;
    people: number;
    quotes: QuoteSummary[];
    lastActivity?: OpportunityView["lastActivity"];
  },
): OpportunityView {
  const legacy =
    o.monthlyFee == null && o.oneTimeFee == null && o.value != null;
  const monthlyFee = legacy
    ? o.dealType === "retainer"
      ? num(o.value)
      : null
    : num(o.monthlyFee);
  const oneTimeFee = legacy
    ? o.dealType === "project"
      ? num(o.value)
      : null
    : num(o.oneTimeFee);
  const stage = normalizeStage(o.stage);
  const probabilityOverride = num(o.probabilityOverride);
  const valueSource = (
    legacy && o.valueSource === "none" ? "verbal" : o.valueSource
  ) as ValueSource;
  const fy = firstYearValue({
    monthlyFee,
    oneTimeFee,
    termMonths: o.termMonths,
  });
  const probability = dealProbability({ stage, probabilityOverride });
  return {
    id: o.id,
    seq: o.seq,
    projectNumber: pitchProjectNumber(o.seq),
    prospectName: o.prospectName,
    businessUnit: o.businessUnit as BusinessUnit,
    website: o.website,
    industry: o.industry,
    contactName: o.contactName,
    contactTitle: o.contactTitle,
    contactEmail: o.contactEmail,
    otherEmails: o.otherEmails,
    contactPhone: o.contactPhone,
    ownerId: o.ownerId,
    ownerName: extra.ownerName,
    source: normalizeSource(o.source),
    referredBy: o.referredBy,
    services: o.services,
    serviceFees: (o.serviceFees ?? {}) as ServiceFees,
    scopeCategory: o.scopeCategory,
    monthlyFee,
    oneTimeFee,
    termMonths: o.termMonths,
    valueSource,
    valueBasis: o.valueBasis,
    probabilityOverride,
    probability,
    firstYearValue: fy,
    weightedValue: fy == null ? null : Math.round(fy * probability),
    stage,
    stageChangedAt: o.stageChangedAt.toISOString(),
    lastTouchDate: o.lastTouchDate,
    nextStep: o.nextStep,
    nextStepDate: o.nextStepDate,
    revisitDate: o.revisitDate,
    quoteNumbers: o.quoteNumbers,
    streakUrl: o.streakUrl,
    asanaUrl: o.asanaUrl,
    clientIdCode: o.clientIdCode,
    notes: o.notes,
    lostCategory: o.lostCategory,
    lostReason: o.lostReason,
    closedAt: o.closedAt?.toISOString() ?? null,
    createdAt: o.createdAt.toISOString(),
    hours: extra.hours,
    people: extra.people,
    quotes: extra.quotes,
    lastActivity: extra.lastActivity ?? null,
  };
}

/** Every opportunity, newest first, with its owner, its quotes and the hours logged to its pitch number. */
export async function listOpportunities(): Promise<OpportunityView[]> {
  const [rows, hours, quotes, latest] = await Promise.all([
    db
      .select({
        o: newBusinessOpportunities,
        ownerName: users.name,
        ownerEmail: users.email,
      })
      .from(newBusinessOpportunities)
      .leftJoin(users, eq(users.id, newBusinessOpportunities.ownerId))
      .orderBy(desc(newBusinessOpportunities.createdAt)),
    db
      .select({
        projectNumber: timeLogs.projectNumber,
        hours: sql<string>`sum(${timeLogs.hours})`,
        people: sql<number>`count(distinct ${timeLogs.userId})::int`,
      })
      .from(timeLogs)
      .where(
        and(
          eq(timeLogs.clientIdCode, INTERNAL_CLIENT_CODE),
          sql`${timeLogs.projectNumber} like '1O87%'`,
        ),
      )
      .groupBy(timeLogs.projectNumber),
    quotesByDeal(),
    latestActivity(),
  ]);
  const byNumber = new Map(hours.map((h) => [h.projectNumber, h]));
  return rows.map(({ o, ownerName, ownerEmail }) => {
    const h = byNumber.get(pitchProjectNumber(o.seq));
    return toView(o, {
      ownerName: ownerName ?? ownerEmail ?? null,
      hours: h ? Number(h.hours) : 0,
      people: h?.people ?? 0,
      quotes: quotes.get(o.id) ?? [],
      lastActivity: latest.get(o.id) ?? null,
    });
  });
}

/** New opportunity with the next pitch number; its first stage goes into the history. */
export async function createOpportunity(
  values: OpportunityValues,
  actorId: string | null,
  opts: { importKey?: string; createdAt?: Date } = {},
) {
  return db.transaction(async (tx) => {
    // Serialises numbering so two people adding a pitch at once can't get the same number.
    await tx.execute(
      sql`lock table ${newBusinessOpportunities} in share row exclusive mode`,
    );
    const [{ next }] = await tx
      .select({
        next: sql<number>`coalesce(max(${newBusinessOpportunities.seq}), 0)::int + 1`,
      })
      .from(newBusinessOpportunities);
    const now = new Date();
    const [row] = await tx
      .insert(newBusinessOpportunities)
      .values({
        ...toRow(values),
        prospectName: values.prospectName,
        seq: next,
        stageChangedAt: now,
        closedAt: isClosedStage(values.stage) ? now : null,
        createdBy: actorId,
        importKey: opts.importKey ?? null,
        ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
      })
      .returning();
    await tx
      .insert(newBusinessStageHistory)
      .values({
        opportunityId: row.id,
        stage: row.stage,
        enteredAt: now,
        changedBy: actorId,
      });
    await tx.insert(newBusinessActivity).values({
      opportunityId: row.id,
      at: opts.createdAt ?? now,
      by: actorId,
      kind: "created",
      toStage: row.stage,
    });
    return row;
  });
}

/** A stage move without the note saying what happened and why. */
export class StageNoteRequired extends Error {}

/** Edits any subset of fields; a stage change is stamped and added to the history. */
export async function updateOpportunity(
  id: string,
  set: Partial<OpportunityValues>,
  actorId: string | null,
  /** note: what happened and why the stage moved; required (when asked) on a move. */
  opts: { note?: string | null; requireNote?: boolean } = {},
) {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(newBusinessOpportunities)
      .where(eq(newBusinessOpportunities.id, id))
      .limit(1);
    if (!current) return null;
    const now = new Date();
    const stageChanged =
      set.stage !== undefined && set.stage !== normalizeStage(current.stage);
    const note = opts.note?.trim() || null;
    if (stageChanged && opts.requireNote && !note)
      throw new StageNoteRequired("Say what happened and why the deal moves.");
    const changes: ActivityChange[] = changedFields(
      current as unknown as Record<string, unknown>,
      set as Record<string, unknown>,
    );
    // Setting the new fee fields retires the beta `value`, so it can't resurface as a fallback.
    const touchesFees =
      set.monthlyFee !== undefined || set.oneTimeFee !== undefined;
    const [row] = await tx
      .update(newBusinessOpportunities)
      .set({
        ...toRow(set),
        ...(touchesFees ? { value: null } : {}),
        ...(stageChanged
          ? {
              stageChangedAt: now,
              closedAt: isClosedStage(set.stage!) ? now : null,
            }
          : {}),
        updatedAt: now,
      })
      .where(eq(newBusinessOpportunities.id, id))
      .returning();
    if (stageChanged)
      await tx
        .insert(newBusinessStageHistory)
        .values({
          opportunityId: id,
          stage: set.stage!,
          enteredAt: now,
          changedBy: actorId,
        });
    if (stageChanged || changes.length || note)
      await tx.insert(newBusinessActivity).values({
        opportunityId: id,
        at: now,
        by: actorId,
        kind: stageChanged ? "stage" : "edit",
        fromStage: stageChanged ? normalizeStage(current.stage) : null,
        toStage: stageChanged ? set.stage! : null,
        note,
        changes,
      });
    return row;
  });
}

/**
 * Pitches anyone can log hours to under the 1O8 client: every one not won or
 * lost, plus those closed in the last 14 days (the window Asana tasks use).
 */
export async function listPitchProjects() {
  const cutoff = new Date(
    Date.now() - ASANA_COMPLETED_WINDOW_DAYS * 86_400_000,
  );
  const rows = await db
    .select({
      seq: newBusinessOpportunities.seq,
      name: newBusinessOpportunities.prospectName,
      closedAt: newBusinessOpportunities.closedAt,
    })
    .from(newBusinessOpportunities)
    .where(
      or(
        isNull(newBusinessOpportunities.closedAt),
        gte(newBusinessOpportunities.closedAt, cutoff),
      ),
    )
    .orderBy(newBusinessOpportunities.seq);
  return rows.map((r) => ({
    projectNumber: pitchProjectNumber(r.seq),
    name: `Pitch – ${r.name}`,
    asanaTaskGid: null,
    status: r.closedAt ? ("Completed" as const) : ("Open" as const),
    assignee: null,
    url: null,
  }));
}

/** Deals keyed for the sheet import: by import key, and by company name for deals typed in by hand. */
export async function dealsForImport() {
  const rows = await db
    .select({
      id: newBusinessOpportunities.id,
      importKey: newBusinessOpportunities.importKey,
      name: newBusinessOpportunities.prospectName,
    })
    .from(newBusinessOpportunities);
  return {
    byKey: new Map(
      rows.filter((r) => r.importKey).map((r) => [r.importKey!, r.id]),
    ),
    byName: new Map(
      rows
        .filter((r) => !r.importKey)
        .map((r) => [r.name.toLowerCase().replace(/\s+/g, " ").trim(), r.id]),
    ),
  };
}

export async function opportunitiesByIds(ids: string[]) {
  if (!ids.length) return [];
  return db
    .select()
    .from(newBusinessOpportunities)
    .where(inArray(newBusinessOpportunities.id, ids));
}

/** The newest log entry per deal, for the card and the follow-up tile. */
async function latestActivity(): Promise<Map<string, NonNullable<OpportunityView["lastActivity"]>>> {
  const out = new Map<string, NonNullable<OpportunityView["lastActivity"]>>();
  try {
    const rows = await db
      .selectDistinctOn([newBusinessActivity.opportunityId], {
        opportunityId: newBusinessActivity.opportunityId,
        at: newBusinessActivity.at,
        kind: newBusinessActivity.kind,
        fromStage: newBusinessActivity.fromStage,
        toStage: newBusinessActivity.toStage,
        note: newBusinessActivity.note,
        changes: newBusinessActivity.changes,
        byName: users.name,
      })
      .from(newBusinessActivity)
      .leftJoin(users, eq(users.id, newBusinessActivity.by))
      .orderBy(newBusinessActivity.opportunityId, desc(newBusinessActivity.at));
    for (const r of rows)
      out.set(r.opportunityId, {
        at: r.at.toISOString(),
        by: r.byName,
        summary: activitySummary({ ...r, changes: r.changes as ActivityChange[] }),
      });
  } catch (err) {
    // Before db:push adds the table, the board still loads.
    console.error("[new-business] activity", err);
  }
  return out;
}

/** A deal's whole log, newest first. */
export async function listActivity(opportunityId: string) {
  const rows = await db
    .select({
      id: newBusinessActivity.id,
      at: newBusinessActivity.at,
      kind: newBusinessActivity.kind,
      fromStage: newBusinessActivity.fromStage,
      toStage: newBusinessActivity.toStage,
      note: newBusinessActivity.note,
      changes: newBusinessActivity.changes,
      byName: users.name,
      byEmail: users.email,
    })
    .from(newBusinessActivity)
    .leftJoin(users, eq(users.id, newBusinessActivity.by))
    .where(eq(newBusinessActivity.opportunityId, opportunityId))
    .orderBy(desc(newBusinessActivity.at));
  return rows.map((r) => ({
    id: r.id,
    at: r.at.toISOString(),
    by: r.byName ?? r.byEmail ?? null,
    kind: r.kind,
    fromStage: r.fromStage,
    toStage: r.toStage,
    note: r.note,
    changes: r.changes as ActivityChange[],
    summary: activitySummary({ ...r, changes: r.changes as ActivityChange[] }),
  }));
}
