"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileQuestion, Hourglass } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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

/**
 * Deals in Proposal sent / Contract sent with no Quotient quote linked: the
 * owner should link the quote or move the deal back. "Ask" emails them.
 */
export function MissingQuotes({ deals, onOpen }: { deals: OpportunityView[]; onOpen: (o: OpportunityView) => void }) {
  const qc = useQueryClient();
  const ask = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/new-business/${id}/ask-quote`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not ask");
      return json as { to: string; sent: boolean };
    },
    onSuccess: (r) => {
      toast.success(r.sent ? `Asked ${r.to} by email` : `Logged (emails only go out from production): ${r.to}`);
      qc.invalidateQueries({ queryKey: ["new-business"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const list = deals.filter(missingQuote);
  if (!list.length) return null;
  return (
    <section className="rounded-xl border border-amber-500/50 bg-amber-500/5">
      <header className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <FileQuestion className="size-4 text-amber-600" />
        <h2 className="text-sm font-bold">
          {list.length} deal{list.length === 1 ? "" : "s"} past Proposal sent with no Quotient quote
        </h2>
        <span className="text-xs text-muted-foreground">The owner should link the quote, or move the deal back if none went out.</span>
      </header>
      <ul className="divide-y divide-amber-500/20 border-t border-amber-500/20">
        {list.map((o) => {
          const asked = lastAsk(o, "Quotient quote goes");
          return (
            <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
              <button type="button" className="font-semibold hover:underline" onClick={() => onOpen(o)}>
                {o.prospectName}
              </button>
              <span className="text-xs text-muted-foreground">
                {o.stage === "contract_sent" ? "Contract sent" : "Proposal sent"} for {daysSince(o.stageChangedAt)} days · owner{" "}
                {o.ownerName ?? "none"}
                {asked ? ` · asked ${daysSince(asked.at) === 0 ? "today" : `${daysSince(asked.at)} days ago`}` : ""}
              </span>
              <Button
                size="sm"
                variant="outline"
                className="ml-auto"
                disabled={ask.isPending || !o.ownerId}
                onClick={() => ask.mutate(o.id)}
              >
                {asked ? "Ask again" : `Ask ${o.ownerName?.split(" ")[0] ?? "owner"}`}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const lastAsk = (o: OpportunityView, word: string) =>
  o.lastActivity?.summary?.startsWith("Asked ") && o.lastActivity.summary.includes(word) ? o.lastActivity : null;

/**
 * Quotes sent QUOTE_WAIT_DAYS+ days ago that the client hasn't accepted or
 * declined: the owner should follow up, or move the deal to Lost / On hold.
 */
export function WaitingQuotes({ deals, onOpen }: { deals: OpportunityView[]; onOpen: (o: OpportunityView) => void }) {
  const qc = useQueryClient();
  const ask = useMutation({
    mutationFn: async (v: { id: string; quoteNumber: string; days: number }) => {
      const res = await fetch(`/api/new-business/${v.id}/ask-quote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ followUp: { quoteNumber: v.quoteNumber, days: v.days } }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not ask");
      return json as { to: string; sent: boolean };
    },
    onSuccess: (r) => {
      toast.success(r.sent ? `Asked ${r.to} to follow up` : `Logged (emails only go out from production): ${r.to}`);
      qc.invalidateQueries({ queryKey: ["new-business"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const list = deals
    .map((o) => ({ o, w: waitingQuote(o) }))
    .filter((x): x is { o: OpportunityView; w: { quote: QuoteSummary; days: number } } => !!x.w)
    .sort((a, b) => b.w.days - a.w.days);
  if (!list.length) return null;
  return (
    <section className="rounded-xl border border-orange-500/50 bg-orange-500/5">
      <header className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <Hourglass className="size-4 text-orange-600" />
        <h2 className="text-sm font-bold">
          {list.length} quote{list.length === 1 ? "" : "s"} waiting {QUOTE_WAIT_DAYS}+ days for an answer
        </h2>
        <span className="text-xs text-muted-foreground">Follow up, or move the deal to Lost / On hold if it went cold.</span>
      </header>
      <ul className="divide-y divide-orange-500/20 border-t border-orange-500/20">
        {list.map(({ o, w }) => {
          const asked = lastAsk(o, "follow up");
          const viewed = w.quote.lastEvent === "customer_viewed" && w.quote.lastEventAt ? daysSince(w.quote.lastEventAt) : null;
          const expired = w.quote.validUntil && w.quote.validUntil < new Date().toISOString().slice(0, 10);
          return (
            <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
              <button type="button" className="font-semibold hover:underline" onClick={() => onOpen(o)}>
                {o.prospectName}
              </button>
              <span className="text-xs text-muted-foreground">
                #{w.quote.quoteNumber} sent {w.days} days ago
                {viewed != null ? ` · viewed ${viewed === 0 ? "today" : `${viewed} days ago`}` : w.quote.views ? ` · ${w.quote.views} views` : " · no views"}
                {expired ? " · expired" : ""} · owner {o.ownerName ?? "none"}
                {asked ? ` · asked ${daysSince(asked.at) === 0 ? "today" : `${daysSince(asked.at)} days ago`}` : ""}
              </span>
              <Button
                size="sm"
                variant="outline"
                className="ml-auto"
                disabled={ask.isPending || !o.ownerId}
                onClick={() => ask.mutate({ id: o.id, quoteNumber: w.quote.quoteNumber, days: w.days })}
              >
                {asked ? "Ask again" : `Ask ${o.ownerName?.split(" ")[0] ?? "owner"} to follow up`}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
