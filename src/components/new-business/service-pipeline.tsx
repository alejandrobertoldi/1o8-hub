"use client";

import { Layers } from "lucide-react";
import { pipelineByService, type OpportunityView } from "@/lib/new-business";
import { money } from "./format";

/**
 * Open pipeline per service line (email, web, paid social…), so leadership can
 * see what work may land and plan people ahead. Weighted = value × stage
 * probability.
 */
export function ServicePipeline({ deals }: { deals: OpportunityView[] }) {
  const rows = pipelineByService(deals);
  if (!rows.length) return null;
  const maxWeighted = Math.max(...rows.map((r) => r.weightedFirstYear), 1);
  const estimated = rows.some((r) => r.estimatedShare > 0);

  return (
    <section className="rounded-xl border bg-card">
      <header className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <Layers className="size-4 text-brand" />
        <h2 className="text-sm font-bold">Open pipeline by service line</h2>
        <span className="text-xs text-muted-foreground">
          What may land per line, for resource planning. Weighted = value × stage probability.
        </span>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-2 font-bold">Service line</th>
              <th className="px-3 py-2 text-right font-bold">Deals</th>
              <th className="px-3 py-2 text-right font-bold">Monthly</th>
              <th className="px-3 py-2 text-right font-bold">One-time</th>
              <th className="px-3 py-2 text-right font-bold">First year</th>
              <th className="px-4 py-2 font-bold">Weighted first year</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.service} className="border-t">
                <td className="px-4 py-2 font-medium">
                  {r.service}
                  {r.estimatedShare > 0 && (
                    <span
                      className="ml-1 text-amber-600"
                      title={`${Math.round(r.estimatedShare * 100)}% of this line's value is an even split of multi-line deals with no per-line amount`}
                    >
                      *
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{r.deals}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.monthly ? `${money(r.monthly)}/mo` : "–"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.oneTime ? money(r.oneTime) : "–"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(r.firstYear)}</td>
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2">
                    <div className="h-2 min-w-24 flex-1 rounded-full bg-muted">
                      <div
                        className="h-2 rounded-full bg-brand"
                        style={{ width: `${(r.weightedFirstYear / maxWeighted) * 100}%` }}
                      />
                    </div>
                    <span className="w-20 text-right font-semibold tabular-nums">{money(r.weightedFirstYear)}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {estimated && (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">
          <span className="text-amber-600">*</span> Includes deals with several lines and no per-line amount; their
          value is split evenly. Set the amount per line on the deal to sharpen it.
        </p>
      )}
    </section>
  );
}
