/**
 * Quotient quote line items ("price items") and the service line each one
 * belongs to. Pure: reads the webhook's selected_items and the "Quotes with
 * Price Items" export, and turns a quote's items into fees per service line.
 */
import { parseCsv, quoteNumberOf, toAmount } from "./quotient";

export type QuoteItem = {
  code: string | null;
  title: string;
  category: string | null;
  subscription: string | null;
  quantity: number | null;
  unitPrice: number | null;
  total: number;
  /** Monthly equivalent of a repeating item (0 for one-off items). */
  monthly: number;
  oneTime: number;
};

const str = (v: unknown) => (typeof v === "string" ? v.trim() || null : typeof v === "number" ? String(v) : null);
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Monthly / one-time amounts of one item. Quotient writes repeating items as
 * "Month, 3, 12" (every 3 months, for 12) or "Week, 1"; the price is per
 * period, so it is turned into a monthly figure. No subscription = one-off.
 */
export function itemAmounts(total: number, subscription: string | null): { monthly: number; oneTime: number } {
  const s = (subscription ?? "").toLowerCase().trim();
  if (!s) return { monthly: 0, oneTime: round(total) };
  const every = Math.max(1, Number(s.split(",")[1]?.trim()) || 1);
  if (s.startsWith("week")) return { monthly: round((total * 52) / 12 / every), oneTime: 0 };
  if (s.startsWith("year") || s.startsWith("annual")) return { monthly: round(total / 12 / every), oneTime: 0 };
  if (s.startsWith("day")) return { monthly: round((total * 365) / 12 / every), oneTime: 0 };
  return { monthly: round(total / every), oneTime: 0 };
}

function makeItem(f: {
  code: unknown;
  title: unknown;
  category: unknown;
  subscription: unknown;
  quantity: unknown;
  unitPrice: unknown;
  total: unknown;
}): QuoteItem | null {
  const title = str(f.title) ?? str(f.code);
  if (!title) return null;
  const quantity = toAmount(f.quantity);
  const unitPrice = toAmount(f.unitPrice);
  // Quotient's samples carry quantity 0 with a real item_total, so the total wins.
  const total = toAmount(f.total) ?? (unitPrice ?? 0) * (quantity || 1);
  const subscription = str(f.subscription);
  return {
    code: str(f.code),
    title,
    category: str(f.category),
    subscription,
    quantity,
    unitPrice,
    total: round(total),
    ...itemAmounts(total, subscription),
  };
}

/** Items from a webhook payload's selected_items. */
export function itemsFromWebhook(items: unknown): QuoteItem[] {
  if (!Array.isArray(items)) return [];
  return items.flatMap((it) => {
    const i = (it ?? {}) as Record<string, unknown>;
    const item = makeItem({
      code: i.item_code,
      title: i.heading,
      category: i.sales_category,
      subscription: i.subscription,
      quantity: i.quantity,
      unitPrice: i.unit_price,
      total: i.item_total,
    });
    return item ? [item] : [];
  });
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");

/** True when the CSV is Quotient's "Quotes with Price Items" export (one row per item). */
export function isItemsExport(text: string): boolean {
  const head = (parseCsv(text.slice(0, 4000))[0] ?? []).map(norm);
  return head.includes("quotenumber") && (head.includes("itemtitle") || head.includes("itemcode"));
}

/** Quote number → its items, from the "Quotes with Price Items" export. */
export function parseItemsExport(text: string): Map<string, QuoteItem[]> {
  const rows = parseCsv(text);
  const out = new Map<string, QuoteItem[]>();
  if (!rows.length) return out;
  const head = rows[0].map(norm);
  const col = (...names: string[]) => head.findIndex((h) => names.map(norm).includes(h));
  const ix = {
    number: col("Quote number"),
    code: col("Item code"),
    title: col("Item title", "Heading"),
    category: col("Sales category"),
    subscription: col("Subscription"),
    quantity: col("Quantity"),
    unitPrice: col("Unit price"),
    total: col("Item total"),
  };
  const at = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() || null : null);
  for (const r of rows.slice(1)) {
    const n = quoteNumberOf(at(r, ix.number));
    const item =
      n &&
      makeItem({
        code: at(r, ix.code),
        title: at(r, ix.title),
        category: at(r, ix.category),
        subscription: at(r, ix.subscription),
        quantity: at(r, ix.quantity),
        unitPrice: at(r, ix.unitPrice),
        total: at(r, ix.total),
      });
    if (n && item) out.set(n, [...(out.get(n) ?? []), item]);
  }
  return out;
}

/** Monthly / one-time totals of a quote's items. */
export function itemTotals(items: QuoteItem[]): { monthly: number | null; oneTime: number | null } {
  const monthly = round(items.reduce((a, i) => a + i.monthly, 0));
  const oneTime = round(items.reduce((a, i) => a + i.oneTime, 0));
  return { monthly: monthly || null, oneTime: oneTime || null };
}

/**
 * The quote that stands for the deal's value: the newest accepted one, else
 * the newest not declined. Only quotes `has` accepts count (default: with items).
 */
export function pickValueQuote<Q extends { quoteNumber: string; acceptedAt: Date | null; declinedAt: Date | null }>(
  quotes: Q[],
  has: (q: Q) => boolean = (q) => !!(q as { items?: unknown[] | null }).items?.length,
): Q | null {
  const ok = quotes.filter(has);
  const newest = (a: Q, b: Q) => Number(b.quoteNumber) - Number(a.quoteNumber);
  return [...ok.filter((q) => q.acceptedAt)].sort(newest)[0] ?? [...ok.filter((q) => !q.declinedAt)].sort(newest)[0] ?? null;
}
