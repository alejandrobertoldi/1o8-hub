import Anthropic from "@anthropic-ai/sdk";
import { and, desc, eq } from "drizzle-orm";
import { getAiFeatureConfig } from "@/lib/ai-config.server";
import { db } from "@/lib/db";
import { hoursAiReports, users } from "@/lib/db/schema";
import { logEventAsync } from "@/lib/event-logger";
import { computeCostUsd, MODEL_RATES } from "@/lib/seo/pricing";
import { buildInsights } from "@/lib/time-logs/insights";
import {
  buildHoursPacket,
  HOURS_REPORT_SCHEMA,
  HOURS_REPORT_SYSTEM,
  hoursReportPrompt,
  previousRange,
  type HoursReport,
} from "./ai-report";

export class HoursReportError extends Error {}

type Actor = { id: string | null; email: string | null; name: string | null };

/** Saved reports are kept per scope: everyone, or one admin's team. */
export const reportScope = (teamScope: string[] | null, userId: string) => (teamScope ? `team:${userId}` : "all");

/** The latest saved report for a range + scope, or null. */
export async function latestHoursReport(from: string, to: string, scope: string) {
  const [row] = await db
    .select({
      id: hoursAiReports.id,
      report: hoursAiReports.report,
      instruction: hoursAiReports.instruction,
      model: hoursAiReports.model,
      createdAt: hoursAiReports.createdAt,
      createdBy: users.name,
    })
    .from(hoursAiReports)
    .leftJoin(users, eq(users.id, hoursAiReports.createdBy))
    .where(and(eq(hoursAiReports.scope, scope), eq(hoursAiReports.rangeFrom, from), eq(hoursAiReports.rangeTo, to)))
    .orderBy(desc(hoursAiReports.createdAt))
    .limit(1);
  return row ? { ...row, report: row.report as HoursReport, createdAt: row.createdAt.toISOString() } : null;
}

/** Claude reads the range's hours (and the period before) and writes the report; it is saved and returned. */
export async function generateHoursReport(opts: {
  from: string;
  to: string;
  teamScope: string[] | null;
  instruction?: string | null;
  actor: Actor & { id: string };
}) {
  const cfg = await getAiFeatureConfig("hours_ai_report");
  if (!cfg.enabled) throw new HoursReportError("The hours AI report is switched off in Admin → Configuration.");
  if (!process.env.ANTHROPIC_API_KEY) throw new HoursReportError("ANTHROPIC_API_KEY is not set.");

  const filters = { userIds: opts.teamScope ?? undefined };
  const prev = previousRange(opts.from, opts.to);
  const [cur, before] = await Promise.all([
    buildInsights(opts.from, opts.to, undefined, filters),
    buildInsights(prev.from, prev.to, undefined, filters),
  ]);
  if (!cur.entries.length) throw new HoursReportError("No hours logged in this range.");
  const packet = buildHoursPacket(cur, before.entries.length ? before : null);

  const started = Date.now();
  const anthropic = new Anthropic({ maxRetries: 1 });
  let res: Anthropic.Message;
  try {
    res = await anthropic.messages
      .stream({
        model: cfg.model,
        max_tokens: cfg.maxTokens,
        system: [{ type: "text", text: [HOURS_REPORT_SYSTEM, cfg.systemPrompt].filter(Boolean).join("\n\n") }],
        messages: [{ role: "user", content: hoursReportPrompt(packet, opts.instruction) }],
        thinking: { type: "adaptive" },
        output_config: { effort: "high", format: { type: "json_schema", schema: HOURS_REPORT_SCHEMA } },
      } as Anthropic.MessageStreamParams)
      .finalMessage();
  } catch (e) {
    await logEventAsync({
      userEmail: opts.actor.email,
      userName: opts.actor.name,
      section: "hours",
      action: "claude:hours_report",
      status: "error",
      resourceType: "hours_ai_report",
      resourceLabel: `${opts.from} → ${opts.to}`,
      message: e instanceof Error ? e.message : String(e),
      durationMs: Date.now() - started,
    });
    if (e instanceof Anthropic.AuthenticationError) throw new HoursReportError("Claude rejected the API key.");
    if (e instanceof Anthropic.RateLimitError) throw new HoursReportError("Claude is busy (rate limit). Try again in a minute.");
    if (e instanceof Anthropic.APIError) throw new HoursReportError(`Claude answered ${e.status}: ${e.message}`);
    throw e;
  }

  const usage = res.usage;
  const costUsd = MODEL_RATES[res.model]
    ? computeCostUsd(res.model, {
        input_tokens: usage.input_tokens,
        output_tokens: usage.output_tokens,
        cache_creation_input_tokens: usage.cache_creation_input_tokens ?? 0,
        cache_read_input_tokens: usage.cache_read_input_tokens ?? 0,
      })
    : null;
  await logEventAsync({
    userEmail: opts.actor.email,
    userName: opts.actor.name,
    section: "hours",
    action: "claude:hours_report",
    resourceType: "hours_ai_report",
    resourceLabel: `${opts.from} → ${opts.to}`,
    detail: { model: res.model, usage, stopReason: res.stop_reason, costUsd },
    durationMs: Date.now() - started,
  });

  if (res.stop_reason === "refusal") throw new HoursReportError("Claude declined to write this report. Try again.");
  if (res.stop_reason === "max_tokens") throw new HoursReportError("Claude ran out of room. Raise Max tokens in Admin → Configuration.");
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  let report: HoursReport;
  try {
    report = JSON.parse(text) as HoursReport;
  } catch {
    throw new HoursReportError("Claude's answer couldn't be read. Try again.");
  }

  const [row] = await db
    .insert(hoursAiReports)
    .values({
      rangeFrom: opts.from,
      rangeTo: opts.to,
      scope: reportScope(opts.teamScope, opts.actor.id),
      report,
      instruction: opts.instruction?.trim() || null,
      model: res.model,
      costUsd: costUsd == null ? null : String(costUsd),
      createdBy: opts.actor.id,
    })
    .returning({ id: hoursAiReports.id, createdAt: hoursAiReports.createdAt });
  return {
    id: row.id,
    report,
    instruction: opts.instruction?.trim() || null,
    model: res.model,
    createdAt: row.createdAt.toISOString(),
    createdBy: opts.actor.name,
  };
}
