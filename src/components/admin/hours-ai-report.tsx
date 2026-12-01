"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fmtHM } from "@/lib/hours/dashboard-utils";
import type { HoursReport } from "@/lib/hours/ai-report";
import { cn } from "@/lib/utils";

type Saved = {
  id: string;
  report: HoursReport;
  instruction: string | null;
  model: string | null;
  createdAt: string;
  createdBy: string | null;
};

const CARD = "rounded-xl border border-stone-200 bg-card p-4 dark:border-zinc-800";
const SEVERITY: Record<HoursReport["findings"][number]["severity"], string> = {
  high: "bg-red-500",
  medium: "bg-amber-500",
  low: "bg-stone-400",
};

/**
 * Claude's read of the range: where the hours go and what to optimise. Covers
 * everyone in the viewer's scope for the dates picked; the member / client /
 * department filters don't apply. The latest report per range is saved, so
 * opening it again costs nothing; "Regenerate" pays for a new one.
 */
export function HoursAiReport({ from, to }: { from: string; to: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(true);
  const [focus, setFocus] = useState("");
  const key = ["hours-ai-report", from, to];

  const { data, isLoading } = useQuery<{ report: Saved | null }>({
    queryKey: key,
    queryFn: async () => {
      const res = await fetch(`/api/hours/ai-report?from=${from}&to=${to}`);
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to load the AI report");
      return res.json();
    },
  });

  const generate = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/hours/ai-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from, to, instruction: focus.trim() || undefined }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "The report failed");
      return json as { report: Saved };
    },
    onSuccess: (json) => {
      qc.setQueryData(key, json);
      setOpen(true);
      setFocus("");
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const saved = data?.report ?? null;
  const r = saved?.report;

  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="flex items-center gap-2 text-left" onClick={() => setOpen((o) => !o)} disabled={!r}>
          {r ? open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" /> : <Sparkles className="size-4 text-brand" />}
          <span className="text-sm font-bold">AI report: where the hours go</span>
          {saved && (
            <span className="text-[11px] text-muted-foreground">
              {new Date(saved.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
              {saved.createdBy ? ` · ${saved.createdBy}` : ""}
            </span>
          )}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="Focus (optional), e.g. meetings, Web Dev"
            maxLength={500}
            className="h-8 w-64 rounded-md border border-border bg-transparent px-2 text-xs text-field-text placeholder:text-muted-foreground"
          />
          <Button size="sm" onClick={() => generate.mutate()} disabled={generate.isPending || isLoading} className="gap-1">
            {generate.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
            {generate.isPending ? "Analysing… (about a minute)" : saved ? "Regenerate" : "Generate report"}
          </Button>
        </div>
      </div>

      {!r && !generate.isPending && (
        <p className="mt-2 text-xs text-muted-foreground">
          Claude reads every entry from {from} to {to} (notes included), compares it with client estimates and the period
          before, and says where the time goes and what to change. The member, client and department filters don&apos;t apply.
        </p>
      )}

      {r && open && (
        <div className="mt-4 space-y-5">
          <div>
            <p className="text-base font-semibold">{r.headline}</p>
            <p className="mt-1 text-sm text-muted-foreground">{r.summary}</p>
            {saved?.instruction && <p className="mt-1 text-[11px] text-muted-foreground">Focus: {saved.instruction}</p>}
          </div>

          {r.whereHoursGo.length > 0 && (
            <section>
              <h3 className="mb-2 text-[10px] font-bold uppercase text-muted-foreground">Where the hours go</h3>
              <div className="space-y-2">
                {r.whereHoursGo.map((a) => (
                  <div key={a.area} className="grid gap-1 md:grid-cols-[minmax(0,18rem)_1fr] md:gap-4">
                    <div>
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-medium">{a.area}</span>
                        <span className="shrink-0 whitespace-nowrap tabular-nums text-muted-foreground">{fmtHM(a.hours)} · {Math.round(a.sharePct)}%</span>
                      </div>
                      <div className="mt-1 h-1.5 rounded bg-muted">
                        <div className="h-1.5 rounded bg-brand" style={{ width: `${Math.min(100, Math.max(2, a.sharePct))}%` }} />
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">{a.comment}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {r.findings.length > 0 && (
            <section>
              <h3 className="mb-2 text-[10px] font-bold uppercase text-muted-foreground">Findings</h3>
              <ul className="space-y-2">
                {r.findings.map((f) => (
                  <li key={f.title} className="flex gap-2 text-sm">
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", SEVERITY[f.severity])} title={`${f.severity} impact`} />
                    <div>
                      <span className="font-medium">{f.title}.</span> <span className="text-muted-foreground">{f.detail}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {r.opportunities.length > 0 && (
            <section>
              <h3 className="mb-2 text-[10px] font-bold uppercase text-muted-foreground">What to optimise</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-[11px] text-muted-foreground">
                      <th className="py-1.5 pr-3 font-medium">Opportunity</th>
                      <th className="py-1.5 pr-3 font-medium">Owner</th>
                      <th className="py-1.5 pr-3 text-right font-medium">Hours / month</th>
                      <th className="py-1.5 font-medium">Effort</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.opportunities.map((o) => (
                      <tr key={o.title} className="border-b align-top last:border-0">
                        <td className="py-2 pr-3">
                          <div className="font-medium">{o.title}</div>
                          <div className="text-xs text-muted-foreground">{o.action}</div>
                        </td>
                        <td className="py-2 pr-3 text-xs">{o.owner}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{o.hoursPerMonth > 0 ? `~${fmtHM(o.hoursPerMonth)}` : "—"}</td>
                        <td className="py-2 text-xs capitalize">{o.effort}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {r.dataQuality.length > 0 && (
            <section>
              <h3 className="mb-2 text-[10px] font-bold uppercase text-muted-foreground">Logging gaps that limit this report</h3>
              <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                {r.dataQuality.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </section>
          )}
          <p className="text-[10px] text-muted-foreground">Written by Claude{saved?.model ? ` (${saved.model})` : ""} from the logged hours. Check the numbers before acting on them.</p>
        </div>
      )}
    </div>
  );
}
