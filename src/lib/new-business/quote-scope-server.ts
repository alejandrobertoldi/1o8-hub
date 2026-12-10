import Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { getAiFeatureConfig } from "@/lib/ai-config.server";
import { db } from "@/lib/db";
import { newBusinessQuotes, newBusinessScopeRules } from "@/lib/db/schema";
import { logEventAsync } from "@/lib/event-logger";
import { computeCostUsd, MODEL_RATES } from "@/lib/seo/pricing";
import {
  conceptKey,
  normalizeSplits,
  SCOPE_SCHEMA,
  SCOPE_SYSTEM,
  scopePrompt,
  textHash,
  webhookQuoteText,
  type QuoteScope,
  type ScopeAnswer,
} from "./quote-scope";
import { refreshDealServiceFees, scopeRules } from "./quotes-server";

export class ScopeReadError extends Error {}

type Actor = { email: string | null; name: string | null };
type Source = { kind: "text"; text: string; from: "webhook" | "paste" } | { kind: "pdf"; base64: string };

/**
 * Claude reads a quote (its text or PDF) and returns the agency fee
 * concepts. The scope is stored on the quote, concepts it hasn't seen get
 * Claude's suggested split as an "ai" rule (to review), and the deal's fees
 * per service line are recomputed.
 */
export async function readQuoteScope(quoteId: string, source: Source, actor: Actor) {
  const [q] = await db.select().from(newBusinessQuotes).where(eq(newBusinessQuotes.id, quoteId)).limit(1);
  if (!q) throw new ScopeReadError("Quote not found.");
  const cfg = await getAiFeatureConfig("quote_scope_reader");
  if (!cfg.enabled) throw new ScopeReadError("Quote scope reading is switched off in Admin → Configuration.");
  if (!process.env.ANTHROPIC_API_KEY) throw new ScopeReadError("ANTHROPIC_API_KEY is not set.");

  // The instructions are part of the hash: when they change, the same quote is read again.
  const hash = textHash(SCOPE_SYSTEM + (source.kind === "pdf" ? source.base64 : source.text));
  const prev = q.scope as QuoteScope | null;
  if (prev?.textHash === hash) return { scope: prev, cached: true };

  const rules = await scopeRules();
  const prompt = scopePrompt(source.kind === "pdf" ? "(the attached PDF)" : source.text, [...rules.values()].map((r) => r.key));
  const content: Anthropic.ContentBlockParam[] =
    source.kind === "pdf"
      ? [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: source.base64 } }, { type: "text", text: prompt }]
      : [{ type: "text", text: prompt }];

  const started = Date.now();
  const label = `Quote #${q.quoteNumber}`;
  const anthropic = new Anthropic({ maxRetries: 1 });
  let res: Anthropic.Message;
  try {
    res = await anthropic.messages
      .stream({
        model: cfg.model,
        max_tokens: cfg.maxTokens,
        system: [{ type: "text", text: [SCOPE_SYSTEM, cfg.systemPrompt].filter(Boolean).join("\n\n") }],
        messages: [{ role: "user", content }],
        thinking: { type: "adaptive" },
        output_config: { effort: "medium", format: { type: "json_schema", schema: SCOPE_SCHEMA } },
      } as Anthropic.MessageStreamParams)
      .finalMessage();
  } catch (e) {
    await logEventAsync({
      userEmail: actor.email,
      userName: actor.name,
      section: "new-business",
      action: "claude:quote_scope",
      status: "error",
      resourceType: "quote",
      resourceLabel: label,
      message: e instanceof Error ? e.message : String(e),
      durationMs: Date.now() - started,
    });
    if (e instanceof Anthropic.AuthenticationError) throw new ScopeReadError("Claude rejected the API key.");
    if (e instanceof Anthropic.RateLimitError) throw new ScopeReadError("Claude is busy (rate limit). Try again in a minute.");
    if (e instanceof Anthropic.APIError) throw new ScopeReadError(`Claude answered ${e.status}: ${e.message}`);
    throw e;
  }
  const u = res.usage;
  const costUsd = MODEL_RATES[res.model]
    ? computeCostUsd(res.model, {
        input_tokens: u.input_tokens,
        output_tokens: u.output_tokens,
        cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
        cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
      })
    : null;
  await logEventAsync({
    userEmail: actor.email,
    userName: actor.name,
    section: "new-business",
    action: "claude:quote_scope",
    resourceType: "quote",
    resourceLabel: label,
    detail: { model: res.model, usage: u, stopReason: res.stop_reason, costUsd },
    durationMs: Date.now() - started,
  });
  if (res.stop_reason === "refusal") throw new ScopeReadError("Claude declined to read this quote.");
  if (res.stop_reason === "max_tokens") throw new ScopeReadError("Claude ran out of room. Raise Max tokens in Admin → Configuration.");
  let a: ScopeAnswer;
  try {
    a = JSON.parse(res.content.map((b) => (b.type === "text" ? b.text : "")).join("")) as ScopeAnswer;
  } catch {
    throw new ScopeReadError("Claude's answer couldn't be read. Try again.");
  }

  const scope: QuoteScope = {
    termMonths: a.termMonths,
    quoteTotal: a.quoteTotal,
    concepts: a.concepts.filter((c) => c.amount > 0),
    excluded: a.excluded,
    notes: a.notes,
    source: source.kind === "pdf" ? "pdf" : source.from,
    model: res.model,
    extractedAt: new Date().toISOString(),
    textHash: hash,
  };
  await db.update(newBusinessQuotes).set({ scope, updatedAt: new Date() }).where(eq(newBusinessQuotes.id, q.id));

  // New concepts get Claude's split, marked "ai" until someone confirms it.
  const seen = new Set(rules.keys());
  for (const s of a.suggestedSplits) {
    const key = conceptKey(s.concept);
    const splits = normalizeSplits(s.splits);
    if (!key || seen.has(key) || !splits) continue;
    seen.add(key);
    await db.insert(newBusinessScopeRules).values({ key, label: s.concept, splits, source: "ai" }).onConflictDoNothing();
  }
  if (q.opportunityId) await refreshDealServiceFees([q.opportunityId]);
  return { scope, cached: false, costUsd };
}

/** After a webhook: reads the quote's items (with descriptions) when they changed. Never throws. */
export async function readScopeFromWebhook(quoteId: string, payload: unknown) {
  const text = webhookQuoteText(payload);
  if (!text) return;
  await readQuoteScope(quoteId, { kind: "text", text, from: "webhook" }, { email: null, name: "Quotient webhook" }).catch((err) =>
    console.error("[quotient] scope read", quoteId, err instanceof Error ? err.message : err),
  );
}
