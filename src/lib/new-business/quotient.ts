/**
 * Quotient quotes. Pure: reads webhook payloads and export rows, splits a
 * quote into monthly and one-time totals, and finds the deal it belongs to.
 *
 * Quotient has no API to pull quotes. Webhooks (Account Settings → Webhooks,
 * admin only) post JSON for six events; the "Summary of Quotes" export
 * (Account Settings → Import / Export Data) covers the past.
 * Docs: https://quotientapp.com/help/quotient-webhooks
 */
import { isOpenStage } from ".";

export const QUOTIENT_EVENTS = {
  quote_sent: "Quote sent",
  customer_viewed: "Customer viewed",
  customer_question: "Customer asked a question",
  quote_accepted: "Quote accepted",
  quote_completed: "Quote completed",
  quote_declined: "Quote declined",
} as const;
export type QuotientEvent = keyof typeof QUOTIENT_EVENTS;
export const isQuotientEvent = (e: unknown): e is QuotientEvent =>
  typeof e === "string" && e in QUOTIENT_EVENTS;

type Item = {
  subscription?: unknown;
  item_total?: unknown;
  quantity?: unknown;
  unit_price?: unknown;
  heading?: unknown;
};
export type QuotientPayload = {
  event_name?: unknown;
  quote_number?: unknown;
  title?: unknown;
  quote_url?: unknown;
  for?: unknown;
  first_sent?: unknown;
  valid_until?: unknown;
  quote_status?: unknown;
  currency?: unknown;
  total_excludes_tax?: unknown;
  total_includes_tax?: unknown;
  quote_for?: {
    name_first?: unknown;
    name_last?: unknown;
    email?: unknown;
    company_name?: unknown;
  } | null;
  selected_items?: Item[] | null;
  accepted?: { when?: unknown; by?: unknown; comments?: unknown } | null;
  declined?: { when?: unknown; by?: unknown; comments?: unknown } | null;
  viewed?: { when?: unknown; by?: unknown; total_views?: unknown } | null;
  question?: { when?: unknown; by?: unknown; text?: unknown } | null;
};

const str = (v: unknown) =>
  typeof v === "string"
    ? v.trim() || null
    : typeof v === "number"
      ? String(v)
      : null;
/** "1,234.50", "$1,234", 1234.5 → 1234.5 */
export const toAmount = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = str(v)?.replace(/[^0-9.-]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
/** "#00554", "554", 554 → "554" */
export const quoteNumberOf = (v: unknown): string | null => {
  const digits = str(v)?.replace(/\D/g, "");
  return digits ? String(Number(digits)) : null;
};
/** Quotient sends dates as "2026-11-20 14:03:22" or ISO; both parse. */
export const toDate = (v: unknown): Date | null => {
  const s = str(v);
  if (!s) return null;
  const d = new Date(
    /^\d{4}-\d{2}-\d{2} \d/.test(s) ? s.replace(" ", "T") + "Z" : s,
  );
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Monthly and one-time totals from the line items. A subscription item reads
 * like "Month, 3, 12" (every 3 months, for 12); its price is per period, so
 * it is turned into a monthly figure. Everything else is one-time.
 */
export function splitTotals(items: Item[] | null | undefined): {
  monthly: number | null;
  oneTime: number | null;
} {
  if (!items?.length) return { monthly: null, oneTime: null };
  let monthly = 0;
  let oneTime = 0;
  for (const it of items) {
    const total =
      toAmount(it.item_total) ??
      (toAmount(it.unit_price) ?? 0) * (toAmount(it.quantity) ?? 1);
    const sub = (str(it.subscription) ?? "").toLowerCase();
    // "Month, 3, 12" = every 3 months (for 12): the price is per period.
    const every = Math.max(1, Number(sub.split(",")[1]?.trim()) || 1);
    if (!sub) oneTime += total;
    else if (sub.startsWith("week")) monthly += (total * 52) / 12 / every;
    else if (sub.startsWith("year") || sub.startsWith("annual"))
      monthly += total / 12 / every;
    else if (sub.startsWith("day")) monthly += (total * 365) / 12 / every;
    else monthly += total / every;
  }
  return {
    monthly: monthly ? Math.round(monthly * 100) / 100 : null,
    oneTime: oneTime ? Math.round(oneTime * 100) / 100 : null,
  };
}

export type ParsedQuote = {
  quoteNumber: string;
  title: string | null;
  url: string | null;
  status: string | null;
  forName: string | null;
  contactName: string | null;
  contactEmail: string | null;
  companyName: string | null;
  currency: string | null;
  total: number | null;
  monthlyTotal: number | null;
  oneTimeTotal: number | null;
  sentAt: Date | null;
  validUntil: string | null;
};

export type ParsedEvent = {
  event: QuotientEvent;
  at: Date;
  by: string | null;
  text: string | null;
  views: number | null;
};

/** The quote and the event in one webhook post; null if it has no quote number or an unknown event. */
export function parseWebhook(
  p: QuotientPayload,
  now = new Date(),
): { quote: ParsedQuote; event: ParsedEvent } | null {
  const quoteNumber = quoteNumberOf(p.quote_number);
  if (!quoteNumber || !isQuotientEvent(p.event_name)) return null;
  const qf = p.quote_for ?? {};
  const contactName =
    [str(qf.name_first), str(qf.name_last)].filter(Boolean).join(" ") || null;
  const { monthly, oneTime } = splitTotals(p.selected_items);
  const validUntil = toDate(p.valid_until);
  const block =
    p.event_name === "quote_accepted" || p.event_name === "quote_completed"
      ? p.accepted
      : p.event_name === "quote_declined"
        ? p.declined
        : p.event_name === "customer_viewed"
          ? p.viewed
          : p.event_name === "customer_question"
            ? p.question
            : null;
  const b = (block ?? {}) as {
    when?: unknown;
    by?: unknown;
    comments?: unknown;
    text?: unknown;
    total_views?: unknown;
  };
  return {
    quote: {
      quoteNumber,
      title: str(p.title),
      url: quoteHref(str(p.quote_url)),
      status: str(p.quote_status),
      forName: str(p.for),
      contactName,
      contactEmail: str(qf.email)?.toLowerCase() ?? null,
      companyName: str(qf.company_name),
      currency: str(p.currency),
      total: toAmount(p.total_excludes_tax) ?? toAmount(p.total_includes_tax),
      monthlyTotal: monthly,
      oneTimeTotal: oneTime,
      sentAt: toDate(p.first_sent),
      validUntil: validUntil ? validUntil.toISOString().slice(0, 10) : null,
    },
    event: {
      event: p.event_name,
      at:
        toDate(b.when) ??
        (p.event_name === "quote_sent" ? toDate(p.first_sent) : null) ??
        now,
      by: str(b.by),
      text: str(b.text) ?? str(b.comments),
      views: toAmount(b.total_views),
    },
  };
}

/** Quotient sends the customer link as a path ("/q/<token>"); this makes it a full URL. */
export const QUOTIENT_ORIGIN = "https://go.quotientapp.com";
export function quoteHref(url: string | null | undefined): string | null {
  const u = url?.trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u)) return u;
  return `${QUOTIENT_ORIGIN}${u.startsWith("/") ? "" : "/"}${u}`;
}

const DAY = 86_400_000;
/** Accepted or declined quotes stay in "Quotes to link" this long (a new client's win, a loss to record). */
export const SETTLED_RECENT_DAYS = 14;

/**
 * Whether an unlinked quote still asks for a decision. Open quotes do (they
 * are live new business). Accepted / declined ones only for two weeks: after
 * that an unmatched accepted quote is almost always work for an existing
 * client, not a deal. Expired ones never.
 */
export function needsLinking(
  q: { status: string; sentAt: string | null; settledAt: string | null },
  now = Date.now(),
): boolean {
  if (q.status === "Expired") return false;
  if (
    q.status === "Accepted" ||
    q.status === "Declined" ||
    q.status === "Completed"
  ) {
    const at = Date.parse(q.settledAt ?? q.sentAt ?? "");
    return Number.isFinite(at) && now - at <= SETTLED_RECENT_DAYS * DAY;
  }
  return true;
}

/** Status shown for a quote, with "Expired" worked out from valid-until (Quotient sends no event for it). */
export function quoteStatusLabel(
  q: {
    status: string | null;
    lastEvent: string | null;
    validUntil: string | null;
    acceptedAt: unknown;
    declinedAt: unknown;
  },
  today = new Date().toISOString().slice(0, 10),
) {
  if (q.acceptedAt) return "Accepted";
  if (q.declinedAt) return "Declined";
  if (q.validUntil && q.validUntil < today) return "Expired";
  if (q.status) return q.status.replace(/^\w/, (c) => c.toUpperCase());
  return q.lastEvent && isQuotientEvent(q.lastEvent)
    ? QUOTIENT_EVENTS[q.lastEvent]
    : "Sent";
}

/**
 * Whether an export status means won or lost. Quotient calls a sent quote
 * "Awaiting acceptance", so "accept" alone is not enough.
 */
export const isAcceptedStatus = (s: string | null | undefined) =>
  /^\s*(accepted|completed)\b/i.test(s ?? "");
export const isDeclinedStatus = (s: string | null | undefined) =>
  /^\s*declined\b/i.test(s ?? "");

// ─── Matching a quote to a deal ──────────────────────────────────────

export type MatchableDeal = {
  id: string;
  stage: string;
  prospectName: string;
  website: string | null;
  contactEmail: string | null;
  otherEmails: string[];
  quoteNumbers: string[];
};

export const FREE_MAIL = new Set([
  "gmail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "icloud.com",
  "aol.com",
  "live.com",
  "me.com",
  "msn.com",
  "proton.me",
  "protonmail.com",
]);
export const domainOf = (s: string | null | undefined): string | null => {
  if (!s) return null;
  const raw = s.includes("@")
    ? s.split("@").pop()!
    : s.replace(/^https?:\/\//i, "").split(/[/?#]/)[0];
  const d = raw
    .toLowerCase()
    .replace(/^www\./, "")
    .trim();
  return d && d.includes(".") ? d : null;
};
export const companyKey = (s: string | null | undefined) =>
  (s ?? "")
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/\b(inc|llc|co|corp|brands?|foods?)\b\.?/g, "")
    .replace(/[^a-z0-9]/g, "");

/** Picks one deal from several candidates: the only one, else the only open one; otherwise none (a person decides). */
function pick(cands: MatchableDeal[]): MatchableDeal | null {
  const uniq = [...new Map(cands.map((c) => [c.id, c])).values()];
  if (uniq.length === 1) return uniq[0];
  const open = uniq.filter((c) => isOpenStage(c.stage));
  return open.length === 1 ? open[0] : null;
}

export type MatchReason = "quote_number" | "email" | "domain" | "company";

/** The deal a quote belongs to: by quote number, then contact email, then email domain, then company name. */
export function matchQuote(
  q: {
    quoteNumber: string;
    contactEmail: string | null;
    companyName: string | null;
    forName?: string | null;
  },
  deals: MatchableDeal[],
): { deal: MatchableDeal; reason: MatchReason } | null {
  const byNumber = pick(
    deals.filter((d) => d.quoteNumbers.includes(q.quoteNumber)),
  );
  if (byNumber) return { deal: byNumber, reason: "quote_number" };

  const email = q.contactEmail?.toLowerCase() ?? null;
  if (email) {
    const m = pick(
      deals.filter(
        (d) =>
          d.contactEmail?.toLowerCase() === email ||
          d.otherEmails.some((e) => e.toLowerCase() === email),
      ),
    );
    if (m) return { deal: m, reason: "email" };
    const dom = domainOf(email);
    if (dom && !FREE_MAIL.has(dom)) {
      const md = pick(
        deals.filter(
          (d) =>
            domainOf(d.website) === dom ||
            [d.contactEmail, ...d.otherEmails].some((e) => domainOf(e) === dom),
        ),
      );
      if (md) return { deal: md, reason: "domain" };
    }
  }
  for (const name of [q.companyName, q.forName]) {
    const key = companyKey(name);
    if (key.length < 3) continue;
    const mc = pick(deals.filter((d) => companyKey(d.prospectName) === key));
    if (mc) return { deal: mc, reason: "company" };
  }
  return null;
}

/**
 * The move a quote event makes on its own: sent → Proposal sent (from an
 * earlier stage); accepted → Contract sent, where the contract and onboarding
 * checklist must be finished before Won.
 */
export function autoStage(
  event: string | null,
  dealStage: string,
): "proposal_sent" | "contract_sent" | null {
  if (
    (event === "quote_accepted" || event === "quote_completed") &&
    ["lead", "capability_meet", "discovery", "proposal_sent", "on_hold"].includes(dealStage)
  )
    return "contract_sent";
  if (event === "quote_sent" && ["lead", "capability_meet", "discovery"].includes(dealStage))
    return "proposal_sent";
  return null;
}

/**
 * What the deal dialog offers after a quote event, for the owner to confirm:
 * declined → Lost (it needs a reason), accepted on a lost deal → Contract
 * sent, and any automatic move that didn't happen (a quote linked by hand).
 */
export function suggestedStage(
  event: string | null,
  dealStage: string,
): "proposal_sent" | "contract_sent" | "lost" | null {
  if (event === "quote_declined" && dealStage !== "lost" && dealStage !== "won") return "lost";
  if ((event === "quote_accepted" || event === "quote_completed") && dealStage === "lost") return "contract_sent";
  return autoStage(event, dealStage);
}

// ─── The "Summary of Quotes" export ──────────────────────────────────

/** Splits CSV text into rows (quoted fields, commas and newlines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");

/**
 * Quotes from the "Summary of Quotes" export (Quote number, Quote title, For
 * name, First name, Last name, Email, Total value, Currency, Quote status,
 * Last status change, Sent when, Expiry date). The export has no line items,
 * so monthly vs one-time stays unknown; the deal keeps its own split.
 */
export function parseQuotesExport(text: string): {
  quotes: (ParsedQuote & { statusChangedAt: Date | null })[];
  missing: string[];
} {
  const rows = parseCsv(text);
  if (!rows.length) return { quotes: [], missing: ["Quote number"] };
  const head = rows[0].map(norm);
  const col = (...names: string[]) =>
    head.findIndex((h) => names.map(norm).includes(h));
  const ix = {
    number: col("Quote number", "Quote #", "Number"),
    title: col("Quote title", "Title"),
    forName: col("For name", "For"),
    first: col("First name"),
    last: col("Last name"),
    email: col("Email"),
    total: col("Total value", "Total"),
    currency: col("Currency"),
    status: col("Quote status", "Status"),
    changed: col("Last status change"),
    sent: col("Sent when", "Quote date"),
    expiry: col("Expiry date", "Valid until"),
    // Not in Quotient's export: a list of quote number + link (from the quotes page) fills the links in.
    url: col("Quote URL", "URL", "Link"),
  };
  if (ix.number < 0) return { quotes: [], missing: ["Quote number"] };
  const at = (r: string[], i: number) =>
    i >= 0 ? (r[i] ?? "").trim() || null : null;
  const quotes = rows.slice(1).flatMap((r) => {
    const quoteNumber = quoteNumberOf(at(r, ix.number));
    if (!quoteNumber) return [];
    const expiry = toDate(at(r, ix.expiry));
    return [
      {
        quoteNumber,
        title: at(r, ix.title),
        url: quoteHref(at(r, ix.url)),
        status: at(r, ix.status)?.toLowerCase() ?? null,
        forName: at(r, ix.forName),
        contactName:
          [at(r, ix.first), at(r, ix.last)].filter(Boolean).join(" ") || null,
        contactEmail: at(r, ix.email)?.toLowerCase() ?? null,
        companyName: at(r, ix.forName),
        currency: at(r, ix.currency),
        total: toAmount(at(r, ix.total)),
        monthlyTotal: null,
        oneTimeTotal: null,
        sentAt: toDate(at(r, ix.sent)),
        validUntil: expiry ? expiry.toISOString().slice(0, 10) : null,
        statusChangedAt: toDate(at(r, ix.changed)),
      },
    ];
  });
  return { quotes, missing: [] };
}
