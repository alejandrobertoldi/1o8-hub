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
