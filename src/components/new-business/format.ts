import type { OpportunityView } from "@/lib/new-business";

export const money = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
export const today = () => new Date().toISOString().slice(0, 10);
export const daysSince = (iso: string) =>
  Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
export const hrefOf = (url: string) =>
  /^https?:\/\//i.test(url) ? url : `https://${url}`;
export const shortDate = (d: string | null) =>
  d
    ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : "";

/** "$8,000/mo + $3,000 one-time", or "No value yet". */
export function dealValue(
  o: Pick<OpportunityView, "monthlyFee" | "oneTimeFee">,
) {
  const parts = [
    o.monthlyFee != null ? `${money(o.monthlyFee)}/mo` : null,
    o.oneTimeFee != null ? `${money(o.oneTimeFee)} one-time` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" + ") : "No value yet";
}

/** Chip colours for a Quotient status: green won, red lost, blue still open. */
export function quoteStatusTone(status: string | null) {
  if (status === "Accepted" || status === "Completed")
    return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400";
  if (status === "Declined" || status === "Expired")
    return "bg-red-500/10 text-red-600";
  return "bg-sky-500/10 text-sky-700 dark:text-sky-400";
}
