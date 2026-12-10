import { isOpenStage, type OpportunityView, type QuoteSummary } from "@/lib/new-business";
import { daysSince } from "./format";

/** Days a sent quote may wait for an accept or decline before the board flags it. */
export const QUOTE_WAIT_DAYS = 14;

/** The deal's oldest quote still waiting on the client for QUOTE_WAIT_DAYS or more, with how long. */
export function waitingQuote(o: OpportunityView): { quote: QuoteSummary; days: number } | null {
  if (!isOpenStage(o.stage)) return null;
  let best: { quote: QuoteSummary; days: number } | null = null;
  for (const q of o.quotes) {
    // "Awaiting acceptance" is still waiting; "Accepted", "Declined"… are answered.
    if (!q.sentAt || q.acceptedAt || /^\s*(accept|declin|complet|lost|withdraw)/i.test(q.status ?? "")) continue;
    const days = daysSince(q.sentAt);
    if (days >= QUOTE_WAIT_DAYS && (!best || days > best.days)) best = { quote: q, days };
  }
  return best;
}

/** A deal that says a proposal went out, with no Quotient quote to show for it. */
export const missingQuote = (o: OpportunityView) => (o.stage === "proposal_sent" || o.stage === "contract_sent") && !o.quotes.length;
