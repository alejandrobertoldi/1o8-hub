"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ListChecks } from "lucide-react";
import { toast } from "sonner";
import { SERVICES } from "@/lib/new-business";
import { NOT_A_SERVICE } from "@/lib/new-business/quote-items";
import type { PriceItemRow } from "@/lib/new-business/quotes-server";
import { cn } from "@/lib/utils";
import { money } from "./format";

const GUESS = "__guess__";

/**
 * Quotient price items and the service line each counts toward. Deals take
 * their fees per line from their quote's items, so fixing an item here
 * updates every deal that quotes it.
 */
export function PriceItems() {
  const qc = useQueryClient();
  const [showAll, setShowAll] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["new-business-price-items"],
    queryFn: async () => {
      const res = await fetch("/api/new-business/price-items");
      if (!res.ok) throw new Error("Could not load price items");
      return (await res.json()) as { items: PriceItemRow[] };
    },
  });
  const save = useMutation({
    mutationFn: async (v: { key: string; service: string | null }) => {
      const res = await fetch("/api/new-business/price-items", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(v),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Save failed");
      return json as { dealsUpdated: number };
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["new-business-price-items"] });
      qc.invalidateQueries({ queryKey: ["new-business"] });
      toast.success(`Saved · ${r.dealsUpdated} deal${r.dealsUpdated === 1 ? "" : "s"} recalculated`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const items = data?.items ?? [];
  const lineOf = (i: PriceItemRow) => i.service ?? i.guess;
  const unmapped = items.filter((i) => !lineOf(i));
  const shown = showAll ? items : items.filter((i) => !lineOf(i) || !i.service).slice(0, 40);

  return (
    <section className="rounded-xl border bg-card">
      <header className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <ListChecks className="size-4 text-brand" />
        <h2 className="text-sm font-bold">Quote items by service line</h2>
        <span className="text-xs text-muted-foreground">
          Each Quotient price item counts toward one line; deals take their fees per line from their quote.
        </span>
        {unmapped.length > 0 && <span className="text-xs font-semibold text-red-500">{unmapped.length} without a line</span>}
        {items.length > 0 && (
          <button type="button" className="ml-auto text-xs text-brand hover:underline" onClick={() => setShowAll((v) => !v)}>
            {showAll ? "Only ones to check" : `Show all ${items.length}`}
          </button>
        )}
      </header>
      {isLoading ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">Loading…</p>
      ) : !items.length ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">
          No quote items yet. They come in with each Quotient webhook from now on; for past quotes, import Quotient&apos;s
          &ldquo;Quotes with Price Items&rdquo; export (Import → Quotient quotes).
        </p>
      ) : !shown.length ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">Every item has a line picked by hand.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] table-fixed text-sm">
            <colgroup>
              <col />
              <col className="w-20" />
              <col className="w-28" />
              <col className="w-28" />
              <col className="w-52" />
            </colgroup>
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2 font-bold">Item</th>
                <th className="px-3 py-2 text-right font-bold">Quotes</th>
                <th className="px-3 py-2 text-right font-bold">Monthly</th>
                <th className="px-3 py-2 text-right font-bold">One-time</th>
                <th className="px-4 py-2 font-bold">Service line</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i.key} className="border-t">
                  <td className="truncate px-4 py-2" title={i.title}>
                    <span className="font-medium">{i.title}</span>
                    {i.code && <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">{i.code}</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{i.quotes}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{i.monthly ? money(i.monthly) : "–"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{i.oneTime ? money(i.oneTime) : "–"}</td>
                  <td className="px-4 py-1.5">
                    <select
                      aria-label={`Service line for ${i.title}`}
                      className={cn(
                        "w-full rounded-md border bg-background px-2 py-1 text-sm",
                        !lineOf(i) && "border-red-500/60",
                        !i.service && lineOf(i) && "text-muted-foreground",
                      )}
                      disabled={save.isPending}
                      value={i.service ?? GUESS}
                      onChange={(e) => save.mutate({ key: i.key, service: e.target.value === GUESS ? null : e.target.value })}
                    >
                      <option value={GUESS}>
                        {i.guess ? `${i.guess === NOT_A_SERVICE ? "Not a service" : i.guess} (guessed)` : "— pick a line —"}
                      </option>
                      {SERVICES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                      <option value={NOT_A_SERVICE}>Not a service (discount, pass-through…)</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
