"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { money, quoteStatusTone } from "@/components/new-business/format";
import type { QuoteSummary } from "@/lib/new-business";
import { cn } from "@/lib/utils";

type ClientQuote = QuoteSummary & { via: "client" | "deal"; current: boolean };

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";

function amount(q: QuoteSummary) {
  const parts = [
    q.monthlyTotal != null ? `${money(q.monthlyTotal)}/mo` : null,
    q.oneTimeTotal != null ? `${money(q.oneTimeTotal)} one-time` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" + ") : q.total ? money(q.total) : "";
}

/**
 * The client's Quotient quotes: the accepted scope it works under now, and
 * every other quote linked to it or to the deal it was won from. Editors can
 * link a quote by its number and make the current one the SOW link.
 */
export function ClientQuotes({
  clientIdCode,
  sowUrl,
  readOnly,
  onSave,
}: {
  clientIdCode: string;
  sowUrl: string;
  readOnly: boolean;
  onSave: (field: string, value: string) => Promise<void>;
}) {
  const qc = useQueryClient();
  const key = ["client-quotes", clientIdCode];
  const [number, setNumber] = useState("");
  const { data, isLoading } = useQuery<{ quotes: ClientQuote[] }>({
    queryKey: key,
    queryFn: async () => {
      const res = await fetch(`/api/clients/${encodeURIComponent(clientIdCode)}/quotes`);
      if (!res.ok) throw new Error("Could not load quotes");
      return res.json();
    },
  });
  const change = useMutation({
    mutationFn: async ({ method, body }: { method: "POST" | "DELETE"; body: object }) => {
      const res = await fetch(`/api/clients/${encodeURIComponent(clientIdCode)}/quotes`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not save");
    },
    onSuccess: () => {
      setNumber("");
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["new-business-quotes"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const quotes = data?.quotes ?? [];
  const current = quotes.find((q) => q.current);

  return (
    <div className="border-t border-border/30 px-5 py-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Quotient quotes</span>
        {!readOnly && (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (number.trim()) change.mutate({ method: "POST", body: { quoteNumber: number.trim() } });
            }}
          >
            <input
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              placeholder="Quote #, e.g. 554"
              aria-label="Quotient quote number to link"
              className="h-7 w-36 rounded-md border border-field-border bg-field-bg px-2 text-xs text-field-text placeholder:text-muted-foreground"
            />
            <Button type="submit" size="sm" variant="outline" className="h-7" disabled={!number.trim() || change.isPending}>
              Link
            </Button>
          </form>
        )}
      </div>

      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : !quotes.length ? (
        <p className="text-xs text-muted-foreground">
          No quotes linked yet. Link the accepted scope by its Quotient number, or from New Business → Quotes to link.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {quotes.map((q) => (
            <li
              key={q.id}
              className={cn(
                "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-1.5 text-sm",
                q.current ? "border border-emerald-500/30 bg-emerald-500/5" : "bg-muted/30",
              )}
            >
              <span className="font-mono font-semibold">#{q.quoteNumber}</span>
              <span className="min-w-0 flex-1 truncate">{q.title ?? "Untitled"}</span>
              {q.current && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Current scope
                </span>
              )}
              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", quoteStatusTone(q.status))}>{q.status}</span>
              <span className="tabular-nums text-xs text-muted-foreground">{amount(q)}</span>
              <span className="text-xs text-muted-foreground">
                {q.acceptedAt ? `accepted ${fmt(q.acceptedAt)}` : q.sentAt ? `sent ${fmt(q.sentAt)}` : ""}
                {q.via === "deal" ? " · from the won deal" : ""}
              </span>
              {q.url && (
                <a href={q.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-brand hover:underline">
                  Open <ExternalLink className="size-3" />
                </a>
              )}
              {!readOnly && q.via === "client" && (
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground"
                  disabled={change.isPending}
                  onClick={() => change.mutate({ method: "DELETE", body: { quoteId: q.id } })}
                >
                  Unlink
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {!readOnly && current?.url && current.url !== sowUrl && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          The SOW link {sowUrl ? "points elsewhere" : "is empty"}.
          <Button size="sm" variant="outline" className="h-7" onClick={() => onSave("SOWURL", current.url!)}>
            Use quote #{current.quoteNumber} as the SOW link
          </Button>
        </p>
      )}
    </div>
  );
}
