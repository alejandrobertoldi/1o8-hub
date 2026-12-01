"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { OpportunityView, QuoteSummary } from "@/lib/new-business";
import { money } from "./format";

type Unlinked = QuoteSummary & {
  forName: string | null;
  contactName: string | null;
  contactEmail: string | null;
  companyName: string | null;
  sentAt: string | null;
};

/** Quotient quotes the hub couldn't place: pick the deal, or set them aside (other units, tests). */
export function QuotesToLink({ deals }: { deals: OpportunityView[] }) {
  const qc = useQueryClient();
  const { data } = useQuery<{ quotes: Unlinked[]; webhookConfigured: boolean }>(
    {
      queryKey: ["new-business-quotes"],
      queryFn: async () => {
        const res = await fetch("/api/new-business/quotes");
        if (!res.ok) throw new Error("Could not load quotes");
        return res.json();
      },
    },
  );
  const [choice, setChoice] = useState<Record<string, string>>({});
  const patch = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: object }) => {
      const res = await fetch(`/api/new-business/quotes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not save");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["new-business-quotes"] });
      qc.invalidateQueries({ queryKey: ["new-business"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const quotes = data?.quotes ?? [];
  if (!quotes.length) return null;
  const sorted = [...deals].sort((a, b) =>
    a.prospectName.localeCompare(b.prospectName),
  );

  return (
    <section className="rounded-xl border bg-card">
      <header className="flex items-center gap-2 border-b px-4 py-2.5">
        <Link2 className="size-4 text-brand" />
        <h2 className="text-sm font-bold">Quotes to link ({quotes.length})</h2>
        <span className="text-xs text-muted-foreground">
          Quotient quotes the hub couldn&apos;t match to a deal. Quotes for
          Heart Creative or Market Foundry: set them aside.
        </span>
      </header>
      <ul className="divide-y">
        {quotes.map((q) => (
          <li
            key={q.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-sm"
          >
            <span className="font-mono font-semibold">#{q.quoteNumber}</span>
            <span className="min-w-0 flex-1">
              <span className="font-medium">{q.title ?? "Untitled"}</span>
              <span className="text-muted-foreground">
                {" "}
                ·{" "}
                {[q.companyName ?? q.forName, q.contactName, q.contactEmail]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <span className="tabular-nums text-muted-foreground">
              {q.total != null && money(q.total)}
            </span>
            <span className="text-xs">{q.status}</span>
            {q.url && (
              <a
                href={q.url}
                target="_blank"
                rel="noreferrer"
                aria-label="Open in Quotient"
                className="text-brand"
              >
                <ExternalLink className="size-3.5" />
              </a>
            )}
            <select
              aria-label={`Deal for quote ${q.quoteNumber}`}
              value={choice[q.id] ?? ""}
              onChange={(e) =>
                setChoice((c) => ({ ...c, [q.id]: e.target.value }))
              }
              className="h-8 max-w-[14rem] rounded-md border border-field-border bg-field-bg px-2 text-xs text-field-text"
            >
              <option value="">Choose the deal…</option>
              {sorted.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.prospectName}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="outline"
              disabled={!choice[q.id] || patch.isPending}
              onClick={() =>
                patch.mutate({ id: q.id, body: { dealId: choice[q.id] } })
              }
            >
              Link
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={patch.isPending}
              onClick={() =>
                patch.mutate({ id: q.id, body: { ignored: true } })
              }
            >
              Not a 1O8 deal
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
