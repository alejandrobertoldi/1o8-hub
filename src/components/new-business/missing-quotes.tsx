"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileQuestion } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { OpportunityView } from "@/lib/new-business";
import { daysSince } from "./format";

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
          const asked = o.lastActivity?.summary?.startsWith("Asked ") ? o.lastActivity : null;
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
