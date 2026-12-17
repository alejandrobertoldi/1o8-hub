import { and, desc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { aac, newBusinessOpportunities, newBusinessQuotes, users } from "@/lib/db/schema";
import { normalizeStage } from "@/lib/new-business";
import { hasSuperPowers } from "@/lib/roles";
import type { QuoteItem } from "@/lib/new-business/quote-items";
import type { QuoteScope } from "@/lib/new-business/quote-scope";
import type { SignedQuoteSummary } from "./new-client-signed";

const num = (v: string | number | null | undefined) => (v == null || v === "" ? null : Number(v));
const isoDay = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * The signed quote behind a client: its won deal (new_business_opportunities.client_id_code)
 * and that deal's accepted Quotient quote, or a quote linked to the client directly.
 */
export async function loadSignedQuote(clientIdCode: string): Promise<SignedQuoteSummary> {
  const [client] = await db
    .select({ clientName: aac.clientName })
    .from(aac)
    .where(eq(aac.clientIdCode, clientIdCode))
    .limit(1);
  const deals = await db
    .select()
    .from(newBusinessOpportunities)
    .where(eq(newBusinessOpportunities.clientIdCode, clientIdCode))
    .orderBy(desc(newBusinessOpportunities.closedAt), desc(newBusinessOpportunities.updatedAt));
  const deal = deals.find((d) => normalizeStage(d.stage) === "won") ?? deals[0] ?? null;

  const quoteWhere = deal
    ? or(eq(newBusinessQuotes.clientIdCode, clientIdCode), eq(newBusinessQuotes.opportunityId, deal.id), deal.quoteNumbers.length ? inArray(newBusinessQuotes.quoteNumber, deal.quoteNumbers) : undefined)
    : eq(newBusinessQuotes.clientIdCode, clientIdCode);
  const quotes = await db
    .select()
    .from(newBusinessQuotes)
    .where(and(quoteWhere, eq(newBusinessQuotes.ignored, false)))
    .orderBy(desc(newBusinessQuotes.acceptedAt), desc(newBusinessQuotes.updatedAt));
  const quote = quotes.find((q) => q.acceptedAt) ?? quotes[0] ?? null;

  const items = (Array.isArray(quote?.items) ? (quote.items as QuoteItem[]) : []).filter((i) => i && i.title);
  const scope = (quote?.scope ?? null) as QuoteScope | null;
  const notes = [scope?.notes, deal?.notes].map((s) => (s ?? "").trim()).filter(Boolean);

  return {
    clientIdCode,
    clientName: client?.clientName || deal?.prospectName || clientIdCode,
    website: deal?.website ?? null,
    contactName: deal?.contactName ?? quote?.contactName ?? null,
    contactEmail: deal?.contactEmail ?? quote?.contactEmail ?? null,
    services: deal?.services ?? [],
    monthly: num(quote?.monthlyTotal) ?? num(deal?.monthlyFee),
    oneTime: num(quote?.oneTimeTotal) ?? num(deal?.oneTimeFee),
    termMonths: scope?.termMonths ?? deal?.termMonths ?? null,
    signedOn: isoDay(quote?.acceptedAt) ?? (deal && normalizeStage(deal.stage) === "won" ? isoDay(deal.closedAt) : null),
    quoteNumber: quote?.quoteNumber ?? deal?.quoteNumbers[0] ?? null,
    quoteUrl: quote?.url ?? null,
    quoteStatus: quote?.status ?? null,
    lines: items.map((i) => ({ title: i.title, category: i.category, monthly: i.monthly, oneTime: i.oneTime })),
    notes,
    dealUrl: deal ? `${process.env.NEXTAUTH_URL || "https://1o8-hub.vercel.app"}/new-business` : null,
  };
}

/**
 * Default recipients for the internal notification (SOP 1.2: Operations,
 * C-Suite, AMs/PMs, department heads, Finance): the hub's owners and super admins
 * plus the client's own team, at their @1o8.agency address.
 */
export async function defaultNotificationRecipients(clientIdCode: string): Promise<string[]> {
  const [client, people] = await Promise.all([
    db.select({ rawData: aac.rawData }).from(aac).where(eq(aac.clientIdCode, clientIdCode)).limit(1).then((r) => r[0]),
    db.select({ name: users.name, email: users.email, role: users.role }).from(users),
  ]);
  const work = (e: string) => e.toLowerCase().endsWith("@1o8.agency");
  const out = new Set<string>();
  for (const p of people) if (hasSuperPowers(p.role) && work(p.email)) out.add(p.email.toLowerCase());
  const raw = (client?.rawData ?? {}) as Record<string, string | undefined>;
  for (const [k, v] of Object.entries(raw)) {
    if (!/_(MF|1o8|108)$/.test(k) || !v?.trim()) continue;
    const name = v.trim().toLowerCase();
    const match = people.find((p) => (p.name ?? "").trim().toLowerCase() === name && work(p.email));
    if (match) out.add(match.email.toLowerCase());
  }
  return [...out].sort();
}
