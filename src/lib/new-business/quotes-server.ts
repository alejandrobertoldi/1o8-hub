import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  aac,
  newBusinessOpportunities,
  newBusinessQuoteEvents,
  newBusinessQuotes,
  type NewBusinessQuote,
} from "@/lib/db/schema";
import { normalizeStage, type QuoteSummary } from ".";
import {
  isAcceptedStatus,
  isDeclinedStatus,
  matchQuote,
  needsLinking,
  parseQuotesExport,
  parseWebhook,
  quoteHref,
  quoteStatusLabel,
  type MatchableDeal,
  type ParsedQuote,
  type QuotientPayload,
} from "./quotient";
import { currentScope, quoteClientMatch, type ClientRow } from "./client-setup";

const num = (v: string | null) => (v == null ? null : Number(v));
const money = (v: number | null) => (v == null ? null : String(v));

export function quoteSummary(q: NewBusinessQuote): QuoteSummary {
  return {
    id: q.id,
    quoteNumber: q.quoteNumber,
    title: q.title,
    status: quoteStatusLabel(q),
    url: quoteHref(q.url),
    monthlyTotal: num(q.monthlyTotal),
    oneTimeTotal: num(q.oneTimeTotal),
    total: num(q.total),
    views: q.views,
    lastEvent: q.lastEvent,
    lastEventAt: q.lastEventAt?.toISOString() ?? null,
    sentAt: q.sentAt?.toISOString() ?? null,
    acceptedAt: q.acceptedAt?.toISOString() ?? null,
    validUntil: q.validUntil,
  };
}

/** Linked quotes per deal, newest quote number first. Empty if the quote tables aren't pushed yet. */
export async function quotesByDeal(): Promise<Map<string, QuoteSummary[]>> {
  const out = new Map<string, QuoteSummary[]>();
  try {
    const rows = await db
      .select()
      .from(newBusinessQuotes)
      .where(sql`${newBusinessQuotes.opportunityId} is not null`)
      .orderBy(desc(sql`${newBusinessQuotes.quoteNumber}::int`));
    for (const q of rows)
      out.set(q.opportunityId!, [
        ...(out.get(q.opportunityId!) ?? []),
        quoteSummary(q),
      ]);
  } catch (err) {
    console.error("[new-business] quotes", err);
  }
  return out;
}

/** Quotes nobody has linked or set aside yet ("Quotes to link"). */
export async function unlinkedQuotes() {
  try {
    const [rows, clients] = await Promise.all([
      db
        .select()
        .from(newBusinessQuotes)
        .where(
          and(
            isNull(newBusinessQuotes.opportunityId),
            isNull(newBusinessQuotes.clientIdCode),
            eq(newBusinessQuotes.ignored, false),
          ),
        )
        .orderBy(desc(sql`${newBusinessQuotes.quoteNumber}::int`)),
      clientRows(),
    ]);
    return rows.map((q) => ({
      ...quoteSummary(q),
      needsLinking: needsLinking({
        status: quoteStatusLabel(q),
        sentAt: q.sentAt?.toISOString() ?? null,
        settledAt: (q.acceptedAt ?? q.declinedAt)?.toISOString() ?? null,
      }),
      forName: q.forName,
      contactName: q.contactName,
      contactEmail: q.contactEmail,
      companyName: q.companyName,
      // An existing client this quote looks like (a renewal, new scope): offered, never linked by itself.
      clientSuggestion: quoteClientMatch(q, clients),
    }));
  } catch (err) {
    console.error("[new-business] unlinked quotes", err);
    return [];
  }
}

/** AAC clients, for matching quotes to them. */
async function clientRows(): Promise<ClientRow[]> {
  const rows = await db
    .select({ clientIdCode: aac.clientIdCode, clientName: aac.clientName, clientStatus: aac.clientStatus, rawData: aac.rawData })
    .from(aac);
  return rows.map((r) => ({ ...r, rawData: (r.rawData ?? {}) as Record<string, unknown> }));
}

/** Links a quote to an existing client (or unlinks it with null). It leaves "Quotes to link". */
export async function linkQuoteToClient(quoteId: string, clientIdCode: string | null) {
  const [q] = await db
    .update(newBusinessQuotes)
    .set({ clientIdCode, ignored: false, updatedAt: new Date() })
    .where(eq(newBusinessQuotes.id, quoteId))
    .returning();
  return q ?? null;
}

/** Whether a client code exists in the AAC table. */
export async function clientExists(clientIdCode: string) {
  const [r] = await db.select({ c: aac.clientIdCode }).from(aac).where(eq(aac.clientIdCode, clientIdCode)).limit(1);
  return !!r;
}

/**
 * A client's Quotient quotes: linked to it directly, or to its won deal.
 * Newest quote number first; `current` marks the latest accepted one.
 */
export async function clientQuotes(clientIdCode: string) {
  const deals = await db
    .select({ id: newBusinessOpportunities.id })
    .from(newBusinessOpportunities)
    .where(eq(newBusinessOpportunities.clientIdCode, clientIdCode));
  const rows = await db
    .select()
    .from(newBusinessQuotes)
    .where(
      deals.length
        ? or(eq(newBusinessQuotes.clientIdCode, clientIdCode), inArray(newBusinessQuotes.opportunityId, deals.map((d) => d.id)))
        : eq(newBusinessQuotes.clientIdCode, clientIdCode),
    )
    .orderBy(desc(sql`${newBusinessQuotes.quoteNumber}::int`));
  const quotes = rows.map((q) => ({ ...quoteSummary(q), via: q.clientIdCode === clientIdCode ? ("client" as const) : ("deal" as const) }));
  const current = currentScope(quotes);
  return quotes.map((q) => ({ ...q, current: q.id === current?.id }));
}

/** Finds a quote by its Quotient number (for linking from the client page). */
export async function quoteByNumber(quoteNumber: string) {
  const [q] = await db.select().from(newBusinessQuotes).where(eq(newBusinessQuotes.quoteNumber, quoteNumber)).limit(1);
  return q ?? null;
}

export async function quoteEvents(quoteIds: string[]) {
  if (!quoteIds.length) return [];
  return db
    .select()
    .from(newBusinessQuoteEvents)
    .where(inArray(newBusinessQuoteEvents.quoteId, quoteIds))
    .orderBy(asc(newBusinessQuoteEvents.at));
}

async function matchableDeals(): Promise<MatchableDeal[]> {
  return db
    .select({
      id: newBusinessOpportunities.id,
      stage: newBusinessOpportunities.stage,
      prospectName: newBusinessOpportunities.prospectName,
      website: newBusinessOpportunities.website,
      contactEmail: newBusinessOpportunities.contactEmail,
      otherEmails: newBusinessOpportunities.otherEmails,
      quoteNumbers: newBusinessOpportunities.quoteNumbers,
    })
    .from(newBusinessOpportunities)
    .then((rows) =>
      rows.map((r) => ({ ...r, stage: normalizeStage(r.stage) })),
    );
}

/**
 * Puts the quote number on the deal and, when the deal's number is only an
 * estimate, takes the quote's monthly / one-time split as the deal's value.
 */
async function applyQuoteToDeal(
  dealId: string,
  q: Pick<ParsedQuote, "quoteNumber" | "monthlyTotal" | "oneTimeTotal">,
  takeValue: boolean,
) {
  const [deal] = await db
    .select({
      quoteNumbers: newBusinessOpportunities.quoteNumbers,
      valueSource: newBusinessOpportunities.valueSource,
    })
    .from(newBusinessOpportunities)
    .where(eq(newBusinessOpportunities.id, dealId))
    .limit(1);
  if (!deal) return;
  const hasSplit = q.monthlyTotal != null || q.oneTimeTotal != null;
  await db
    .update(newBusinessOpportunities)
    .set({
      quoteNumbers: deal.quoteNumbers.includes(q.quoteNumber)
        ? deal.quoteNumbers
        : [...deal.quoteNumbers, q.quoteNumber],
      ...(takeValue && hasSplit && deal.valueSource !== "quote"
        ? {
            monthlyFee: money(q.monthlyTotal),
            oneTimeFee: money(q.oneTimeTotal),
            value: null,
            valueSource: "quote",
            valueBasis: `From Quotient #${q.quoteNumber}`,
          }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(newBusinessOpportunities.id, dealId));
}

/** One Quotient webhook post: stores the quote and the event, links it to a deal when it can. */
export async function recordQuotientWebhook(payload: QuotientPayload) {
  const parsed = parseWebhook(payload);
  if (!parsed)
    return { ok: false as const, reason: "No quote number or unknown event" };
  const { quote: q, event: e } = parsed;
  const now = new Date();
  const [existing] = await db
    .select()
    .from(newBusinessQuotes)
    .where(eq(newBusinessQuotes.quoteNumber, q.quoteNumber))
    .limit(1);
  const fields = {
    title: q.title,
    url: q.url,
    status: q.status,
    forName: q.forName,
    contactName: q.contactName,
    contactEmail: q.contactEmail,
    companyName: q.companyName,
    currency: q.currency,
    total: money(q.total),
    monthlyTotal: money(q.monthlyTotal),
    oneTimeTotal: money(q.oneTimeTotal),
    sentAt: q.sentAt ?? existing?.sentAt ?? null,
    validUntil: q.validUntil,
    lastEvent: e.event,
    lastEventAt: e.at,
    raw: payload as object,
    updatedAt: now,
    ...(e.event === "quote_accepted" || e.event === "quote_completed"
      ? { acceptedAt: existing?.acceptedAt ?? e.at, declinedAt: null }
      : {}),
    ...(e.event === "quote_declined" ? { declinedAt: e.at } : {}),
    ...(e.event === "customer_viewed"
      ? { views: e.views ?? (existing?.views ?? 0) + 1 }
      : {}),
  };
  const [row] = existing
    ? await db
        .update(newBusinessQuotes)
        .set(fields)
        .where(eq(newBusinessQuotes.id, existing.id))
        .returning()
    : await db
        .insert(newBusinessQuotes)
        .values({ quoteNumber: q.quoteNumber, origin: "webhook", ...fields })
        .returning();
  await db.insert(newBusinessQuoteEvents).values({
    quoteId: row.id,
    event: e.event,
    at: e.at,
    by: e.by,
    text: e.text,
    payload: payload as object,
  });

  let dealId = row.opportunityId;
  // A quote already filed under an existing client stays there.
  if (!dealId && !row.ignored && !row.clientIdCode) {
    const m = matchQuote(q, await matchableDeals());
    if (m) {
      dealId = m.deal.id;
      await db
        .update(newBusinessQuotes)
        .set({ opportunityId: dealId })
        .where(eq(newBusinessQuotes.id, row.id));
    }
  }
  if (dealId) {
    await applyQuoteToDeal(
      dealId,
      q,
      e.event === "quote_sent" ||
        e.event === "quote_accepted" ||
        e.event === "quote_completed",
    );
    // Dynamic import: server.ts imports this file.
    const { autoMoveFromQuote } = await import("./server");
    await autoMoveFromQuote(dealId, e.event, q.quoteNumber).catch((err) =>
      console.error("[quotient] auto move", q.quoteNumber, err),
    );
  }
  return {
    ok: true as const,
    quoteNumber: q.quoteNumber,
    event: e.event,
    dealId,
  };
}

/** Links a quote to a deal (or unlinks it with null) by hand. */
export async function linkQuote(quoteId: string, dealId: string | null) {
  const [q] = await db
    .update(newBusinessQuotes)
    .set({ opportunityId: dealId, ...(dealId ? { clientIdCode: null } : {}), ignored: false, updatedAt: new Date() })
    .where(eq(newBusinessQuotes.id, quoteId))
    .returning();
  if (q && dealId)
    await applyQuoteToDeal(
      dealId,
      {
        quoteNumber: q.quoteNumber,
        monthlyTotal: num(q.monthlyTotal),
        oneTimeTotal: num(q.oneTimeTotal),
      },
      true,
    );
  if (q && dealId) {
    const { autoMoveFromQuote } = await import("./server");
    const event = q.declinedAt ? null : q.acceptedAt ? "quote_accepted" : q.sentAt ? "quote_sent" : q.lastEvent;
    await autoMoveFromQuote(dealId, event, q.quoteNumber).catch((err) =>
      console.error("[quotient] auto move", q.quoteNumber, err),
    );
  }
  return q ?? null;
}

/** Sets a quote aside (another business unit, a test…) or brings it back. */
export async function ignoreQuote(quoteId: string, ignored: boolean) {
  const [q] = await db
    .update(newBusinessQuotes)
    .set({ ignored, updatedAt: new Date() })
    .where(eq(newBusinessQuotes.id, quoteId))
    .returning();
  return q ?? null;
}

/**
 * The "Summary of Quotes" export: adds quotes the hub hasn't seen and fills
 * gaps in ones it has (a webhook's data wins). Dry run unless `apply`.
 */
const isLinkOnly = (q: {
  title: string | null;
  total: number | null;
  status: string | null;
}) => !q.title && q.total == null && !q.status;

export async function importQuotesExport(csv: string, apply: boolean) {
  const { quotes, missing } = parseQuotesExport(csv);
  if (missing.length)
    return {
      error: `The file has no ${missing.join(", ")} column. Use Quotient's "Summary of Quotes" export.`,
    };
  const [existing, deals] = await Promise.all([
    db.select().from(newBusinessQuotes),
    matchableDeals(),
  ]);
  const byNumber = new Map(existing.map((q) => [q.quoteNumber, q]));
  const dealName = new Map(deals.map((d) => [d.id, d.prospectName]));
  const plan = quotes
    .filter((q) => !isLinkOnly(q) || byNumber.has(q.quoteNumber))
    .map((q) => {
      const have = byNumber.get(q.quoteNumber);
      const m = have?.opportunityId ? null : matchQuote(q, deals);
      return {
        quote: q,
        action: have ? ("update" as const) : ("create" as const),
        dealId: have?.opportunityId ?? m?.deal.id ?? null,
        dealName: dealName.get(have?.opportunityId ?? m?.deal.id ?? "") ?? null,
        matchedBy: have?.opportunityId ? "already linked" : (m?.reason ?? null),
      };
    });
  if (apply) {
    for (const p of plan) {
      const q = p.quote;
      const have = byNumber.get(q.quoteNumber);
      // A links-only row (number + URL) fills in the link of a quote we have; it never creates one.
      if (isLinkOnly(q)) {
        if (have && q.url && have.url !== q.url)
          await db
            .update(newBusinessQuotes)
            .set({ url: q.url, updatedAt: new Date() })
            .where(eq(newBusinessQuotes.id, have.id));
        continue;
      }
      const status = q.status ?? null;
      const accepted = isAcceptedStatus(status)
        ? (q.statusChangedAt ?? q.sentAt)
        : null;
      const declined = isDeclinedStatus(status)
        ? (q.statusChangedAt ?? q.sentAt)
        : null;
      const values = {
        title: have?.title ?? q.title,
        url: q.url ?? have?.url ?? null,
        status: have?.lastEvent ? have.status : status,
        forName: have?.forName ?? q.forName,
        contactName: have?.contactName ?? q.contactName,
        contactEmail: have?.contactEmail ?? q.contactEmail,
        companyName: have?.companyName ?? q.companyName,
        currency: have?.currency ?? q.currency,
        total: have?.total ?? money(q.total),
        sentAt: have?.sentAt ?? q.sentAt,
        validUntil: have?.validUntil ?? q.validUntil,
        acceptedAt: have?.acceptedAt ?? accepted,
        declinedAt: have?.declinedAt ?? declined,
        opportunityId: have?.opportunityId ?? p.dealId,
        updatedAt: new Date(),
      };
      if (have)
        await db
          .update(newBusinessQuotes)
          .set(values)
          .where(eq(newBusinessQuotes.id, have.id));
      else
        await db
          .insert(newBusinessQuotes)
          .values({ quoteNumber: q.quoteNumber, origin: "export", ...values });
      // The export has no monthly / one-time split, so it only adds the quote number to the deal.
      if (p.dealId)
        await applyQuoteToDeal(
          p.dealId,
          {
            quoteNumber: q.quoteNumber,
            monthlyTotal: null,
            oneTimeTotal: null,
          },
          false,
        );
    }
  }
  return {
    total: plan.length,
    created: plan.filter((p) => p.action === "create").length,
    updated: plan.filter((p) => p.action === "update").length,
    linked: plan.filter((p) => p.dealId).length,
    rows: plan.map((p) => ({
      quoteNumber: p.quote.quoteNumber,
      title: p.quote.title,
      forName: p.quote.forName,
      total: p.quote.total,
      status: p.quote.status,
      action: p.action,
      dealName: p.dealName,
      matchedBy: p.matchedBy,
    })),
  };
}
