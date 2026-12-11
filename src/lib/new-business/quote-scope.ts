/**
 * A quote's scope read by Claude: the fee concepts it lists ("media + retail
 * management $12,000", "email + SMS $2,000"…) and how each concept splits
 * across service lines (configurable rules, e.g. media + retail → 50 % Paid
 * Media / 50 % Retail Media). Pure: prompt, schema and the maths.
 */
import { canonicalService, SERVICES, type ServiceFees } from ".";

export type ScopeConcept = {
  /** As the quote words it, e.g. "media + retail management". */
  concept: string;
  amount: number;
  billing: "one_time" | "recurring";
  /** Where it appears, e.g. "Q1 2027". */
  period: string | null;
};
export type ScopeExcluded = { label: string; amount: number | null; reason: string };
export type SuggestedSplit = { concept: string; splits: { service: string; pct: number }[] };

export type QuoteScope = {
  termMonths: number | null;
  quoteTotal: number | null;
  concepts: ScopeConcept[];
  excluded: ScopeExcluded[];
  notes: string | null;
  source: "webhook" | "paste" | "pdf";
  model: string;
  extractedAt: string;
  /** Hash of the text read, so the same quote isn't read twice. */
  textHash: string;
};

/** Percent per service line, adding up to 100. */
export type Splits = Record<string, number>;
export type ConceptRule = { key: string; label: string; splits: Splits; source: "ai" | "manual" };

/** "Media + Retail  Management" / "media & retail management" → "media + retail management". */
export const conceptKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/&|\band\b/g, "+")
    .replace(/[^a-z0-9+ ]/g, " ")
    .replace(/\s*\+\s*/g, " + ")
    .replace(/\s+/g, " ")
    .trim();

const round = (n: number) => Math.round(n * 100) / 100;

/** Keeps known service lines with a positive share and scales them to 100. */
/** A saved split must add up to 100%; this much slack covers rounded shares (33.33 × 3). */
export const SPLIT_TOLERANCE = 0.5;

/** Sum of the positive shares in a split as typed (before normalizing). */
export function splitsTotal(splits: Record<string, unknown>): number {
  return Object.values(splits).reduce<number>((a, v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? a + n : a;
  }, 0);
}

export function normalizeSplits(splits: { service: string; pct: number }[] | Splits): Splits | null {
  const pairs = (Array.isArray(splits) ? splits.map((s) => [s.service, s.pct] as const) : Object.entries(splits)).map(([s, p]) => [canonicalService(s), p] as const);
  const known = pairs.filter(([s, p]) => (SERVICES as readonly string[]).includes(s) && Number.isFinite(p) && p > 0);
  const sum = known.reduce((a, [, p]) => a + p, 0);
  if (!sum) return null;
  const out: Splits = {};
  for (const [s, p] of known) out[s] = round(((out[s] ?? 0) + (p / sum) * 100));
  return out;
}

export type ScopeFees = {
  fees: ServiceFees;
  monthly: number | null;
  oneTime: number | null;
  /** Concepts with no rule yet: their money isn't on any line. */
  unassigned: { concept: string; amount: number }[];
  /** Agency total read vs the quote's total (rounding cents are fine). */
  check: { read: number; quoteTotal: number | null; ok: boolean | null };
};

/**
 * Fees per service line from a scope and the concept rules. Recurring money
 * is spread over the term (monthly = total ÷ term months); one-time money
 * stays one-time.
 */
export function scopeFees(scope: Pick<QuoteScope, "concepts" | "termMonths" | "quoteTotal">, rules: Map<string, ConceptRule>, fallbackTerm = 12): ScopeFees {
  const term = scope.termMonths && scope.termMonths > 0 ? scope.termMonths : fallbackTerm;
  const recurring: Record<string, number> = {};
  const oneTime: Record<string, number> = {};
  const unassigned: { concept: string; amount: number }[] = [];
  let read = 0;
  for (const c of scope.concepts) {
    read += c.amount;
    const rule = rules.get(conceptKey(c.concept));
    if (!rule) {
      unassigned.push({ concept: c.concept, amount: c.amount });
      continue;
    }
    const bucket = c.billing === "one_time" ? oneTime : recurring;
    for (const [service, pct] of Object.entries(rule.splits)) bucket[service] = (bucket[service] ?? 0) + (c.amount * pct) / 100;
  }
  const fees: ServiceFees = {};
  for (const s of new Set([...Object.keys(recurring), ...Object.keys(oneTime)])) {
    fees[s] = {
      monthly: recurring[s] ? round(recurring[s] / term) : null,
      oneTime: oneTime[s] ? round(oneTime[s]) : null,
    };
  }
  const recurringTotal = scope.concepts.filter((c) => c.billing === "recurring").reduce((a, c) => a + c.amount, 0);
  const oneTimeTotal = scope.concepts.filter((c) => c.billing === "one_time").reduce((a, c) => a + c.amount, 0);
  const quoteTotal = scope.quoteTotal;
  return {
    fees,
    monthly: recurringTotal ? round(recurringTotal / term) : null,
    oneTime: oneTimeTotal ? round(oneTimeTotal) : null,
    unassigned,
    check: {
      read: round(read),
      quoteTotal,
      // Instalments are often rounded ($11,334 + $11,333…), so a few dollars either way is fine.
      ok: quoteTotal == null ? null : Math.abs(read - quoteTotal) <= Math.max(5, quoteTotal * 0.001),
    },
  };
}

/** Plain text of a webhook payload's quote: title and every item with its description. */
export function webhookQuoteText(payload: unknown): string | null {
  const p = (payload ?? {}) as Record<string, unknown>;
  const items = Array.isArray(p.selected_items) ? (p.selected_items as Record<string, unknown>[]) : [];
  if (!items.length) return null;
  const s = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
  const lines = [`Quote #${s(p.quote_number)}: ${s(p.title)}`, `Currency: ${s(p.currency)}`, `Total (excl. tax): ${s(p.total_excludes_tax)}`, ""];
  for (const it of items) {
    lines.push(`ITEM: ${s(it.heading)}${s(it.item_code) ? ` [${s(it.item_code)}]` : ""}`);
    if (s(it.description)) lines.push(s(it.description));
    lines.push(
      `Price: ${s(it.unit_price)} x ${s(it.quantity) || "1"} = ${s(it.item_total)}${s(it.subscription) ? ` (repeats: ${s(it.subscription)})` : ""}`,
      "",
    );
  }
  return lines.join("\n");
}

/** Short stable hash (FNV-1a) of the text read. */
export function textHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export const SCOPE_SYSTEM = `You read agency quotes (proposals) from 1O8, a marketing agency, and pull out what the client pays the agency, broken down by fee concept.

Rules:
- Only agency fees. Leave out working media / ad spend paid by the client to platforms, out-of-pocket or third-party costs (creator fees, software, travel at cost), and optional add-ons that are "not included in the totals". List each of those under "excluded" with the reason.
- Use the smallest breakdown the quote gives. When a period's fee is broken down in the text, e.g. "(media + retail management $12,000, SEO + AI search $3,000)", return one concept per part with its amount for that period, not the period total.
- When a period has no breakdown, return the period's fee as one concept named after what the work is.
- Name concepts the way the quote words them, short and lower-case (e.g. "media + retail management", "email + sms", "seo + ai search", "creative strategy", "launch strategy + setup"). Use the same name for the same concept across periods.
- Optional items: Quotient quotes often list items with checkboxes the client ticks ("Not selected", "Options selected 0 of 3", "Total $0.00"). If some options are ticked, count only the ticked ones (that is the scope being proposed) and list the unticked ones under "excluded". If none is ticked and the quote is not accepted yet, count every offered option at its price: that is the value on the table, and a $0.00 total only means nothing is ticked yet. If the options are alternatives (pick one of several packages), count only the recommended one, else the first. Once the quote is accepted, count only what was selected and list the rest under "excluded". Say in notes when you counted options that aren't ticked.
- amount is the line's full money over the engagement. A price per month that repeats N months is amount = price x N (e.g. "$3,000 per month (for 12 months)" is 36000, recurring, termMonths 12); per quarter, price x number of quarters. A recurring price with no stated length (a monthly retainer, "monthly support") counts 12 months: amount = price x 12 and termMonths 12; say so in notes.
- billing: "one_time" for setup, launch, build, audit or project fees that happen once; "recurring" for ongoing monthly or quarterly management.
- period: the period or phase the amount belongs to (e.g. "December 2026", "Q1 2027"), or null.
- termMonths: the engagement length in months if stated (e.g. 12), else null. quoteTotal: the agency total of what you counted (one-time plus recurring over the term), not the $0.00 an unticked quote shows.
- The concepts must add up to the agency total (rounding of instalments aside). Say so in notes if they don't.
- For every distinct concept that is NOT in the known rules list, suggest how it splits across these service lines (percentages adding to 100): ${SERVICES.join(", ")}. A combined concept like "media + retail management" splits evenly across the lines it names (50/50 Paid Media / Retail Media) unless the quote gives the parts. A setup or strategy concept splits across the lines whose work it sets up.
- Service lines: photography of any kind (product photos, lifestyle or campaign photo shoots, photo libraries) is "Creative Photo"; other creative work (campaign ideation and creative direction, video, graphic design, ad creative) is "Creative". Affiliate, creator and influencer programs are "Organic Social".`;

export function scopePrompt(quoteText: string, knownConcepts: string[]): string {
  return [
    "Known concepts (they already have a split, don't suggest one):",
    knownConcepts.length ? knownConcepts.map((c) => `- ${c}`).join("\n") : "- (none yet)",
    "",
    "The quote:",
    "<quote>",
    quoteText,
    "</quote>",
  ].join("\n");
}

export const SCOPE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["termMonths", "quoteTotal", "concepts", "excluded", "suggestedSplits", "notes"],
  properties: {
    termMonths: { type: ["integer", "null"] },
    quoteTotal: { type: ["number", "null"] },
    concepts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["concept", "amount", "billing", "period"],
        properties: {
          concept: { type: "string" },
          amount: { type: "number" },
          billing: { type: "string", enum: ["one_time", "recurring"] },
          period: { type: ["string", "null"] },
        },
      },
    },
    excluded: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "amount", "reason"],
        properties: { label: { type: "string" }, amount: { type: ["number", "null"] }, reason: { type: "string" } },
      },
    },
    suggestedSplits: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["concept", "splits"],
        properties: {
          concept: { type: "string" },
          splits: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["service", "pct"],
              properties: { service: { type: "string", enum: [...SERVICES] }, pct: { type: "number" } },
            },
          },
        },
      },
    },
    notes: { type: ["string", "null"] },
  },
} as const;

export type ScopeAnswer = {
  termMonths: number | null;
  quoteTotal: number | null;
  concepts: ScopeConcept[];
  excluded: ScopeExcluded[];
  suggestedSplits: SuggestedSplit[];
  notes: string | null;
};

/** The quote number printed on a Quotient PDF ("QUOTE NUMBER\n536" / "Quote #536"), or null. */
export function quoteNumberFromText(text: string): string | null {
  const m = text.match(/quote\s*(?:number|no\.?|#)\s*:?\s*#?\s*(\d{1,7})\b/i);
  return m ? m[1] : null;
}
