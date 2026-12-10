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
  /** Open, or accepted / declined in the last two weeks; the rest wait under "Show". */
  needsLinking: boolean;
  /** An existing client the quote looks like (renewal, new scope). */
  clientSuggestion: { clientIdCode: string; clientName: string | null; reason: string } | null;
};

type ClientOption = { clientIdCode: string; clientName: string };

/**
 * Quotient quotes the hub couldn't place: pick the deal, file them under an
 * existing client (a renewal or new scope shows on the client's page), or set
 * them aside (other units, tests).
 */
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
  const { data: clients = [] } = useQuery<ClientOption[]>({
    queryKey: ["clients-list"],
    queryFn: async () => {
      const res = await fetch("/api/clients/list");
      if (!res.ok) throw new Error("Could not load clients");
      return res.json();
    },
    staleTime: 10 * 60_000,
  });
  // "deal:<id>" or "client:<code>"; a suggested client is picked until someone chooses.
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [showRest, setShowRest] = useState(false);
  const picked = (q: Unlinked) =>
    choice[q.id] ?? (q.clientSuggestion ? `client:${q.clientSuggestion.clientIdCode}` : "");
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
  const all = data?.quotes ?? [];
  const quotes = all.filter((q) => q.needsLinking);
  const rest = all.filter((q) => !q.needsLinking);
  // Hidden while every quote is linked; it comes back when a new one needs a deal or client.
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
          Open Quotient quotes the hub couldn&apos;t match to a deal, plus ones
          accepted or declined in the last two weeks. Link new business to its
          deal and work for an existing client to that client; mark Heart
          Creative, Market Foundry and tests &ldquo;Not a 1O8 deal&rdquo;.
        </span>
      </header>
      {!quotes.length && (
        <p className="px-4 py-3 text-xs text-muted-foreground">
          Nothing to link right now.
        </p>
      )}
      <ul className="divide-y">
        {[...quotes, ...(showRest ? rest : [])].map((q) => (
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
            {q.clientSuggestion && (
              <span
                className="rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-700 dark:text-sky-400"
                title={`Matched by ${q.clientSuggestion.reason}`}
              >
                Looks like client {q.clientSuggestion.clientIdCode}
              </span>
            )}
            <select
              aria-label={`Deal or client for quote ${q.quoteNumber}`}
              value={picked(q)}
              onChange={(e) =>
                setChoice((c) => ({ ...c, [q.id]: e.target.value }))
              }
              className="h-8 max-w-[16rem] rounded-md border border-field-border bg-field-bg px-2 text-xs text-field-text"
            >
              <option value="">Choose a deal or client…</option>
              <option value="new:">＋ New deal from this quote</option>
              <optgroup label="Deals (new business)">
                {sorted.map((d) => (
                  <option key={d.id} value={`deal:${d.id}`}>
                    {d.prospectName}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Existing clients (renewal, new scope)">
                {clients.map((c) => (
                  <option key={c.clientIdCode} value={`client:${c.clientIdCode}`}>
                    {c.clientIdCode} · {c.clientName}
                  </option>
                ))}
              </optgroup>
            </select>
            <Button
              size="sm"
              variant="outline"
              disabled={!picked(q) || patch.isPending}
              onClick={() => {
                const [kind, value] = [picked(q).slice(0, picked(q).indexOf(":")), picked(q).slice(picked(q).indexOf(":") + 1)];
                patch.mutate({
                  id: q.id,
                  body: kind === "new" ? { createDeal: true } : kind === "deal" ? { dealId: value } : { clientIdCode: value },
                });
              }}
            >
              {picked(q) === "new:" ? "Create deal" : "Link"}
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
      {rest.length > 0 && (
        <button
          type="button"
          onClick={() => setShowRest((v) => !v)}
          className="w-full border-t px-4 py-2 text-left text-xs text-muted-foreground hover:text-foreground"
        >
          {showRest
            ? "Hide older quotes"
            : `Show ${rest.length} older quotes (expired, or accepted / declined over two weeks ago — mostly work for existing clients: link them to the client)`}
        </button>
      )}
    </section>
  );
}
