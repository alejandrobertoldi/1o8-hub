"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, History } from "lucide-react";
import type { ActivityChange, OpportunityView } from "@/lib/new-business";
import { cn } from "@/lib/utils";

type Entry = {
  id: string;
  at: string;
  by: string | null;
  kind: string;
  fromStage: string | null;
  toStage: string | null;
  note: string | null;
  changes: ActivityChange[];
  summary: string;
};

export const whenLabel = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  const date = new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return days <= 0 ? `today` : days === 1 ? "yesterday" : days < 7 ? `${days}d ago` : date;
};

const short = (v: string) => (v ? (v.length > 80 ? `${v.slice(0, 80)}…` : v) : "empty");

/** The deal's follow-up log: the last change on top, and every change (stage moves with their why) on demand. */
export function ActivityLog({ dealId, last }: { dealId: string; last: OpportunityView["lastActivity"] }) {
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery<{ activity: Entry[] }>({
    queryKey: ["new-business-activity", dealId],
    queryFn: async () => {
      const res = await fetch(`/api/new-business/${dealId}/activity`);
      if (!res.ok) throw new Error("Could not load the log");
      return res.json();
    },
    enabled: open,
  });

  return (
    <div className="rounded-lg border bg-muted/20 px-3 py-2 sm:col-span-2">
      <button type="button" className="flex w-full items-start gap-2 text-left text-sm" onClick={() => setOpen((o) => !o)}>
        <History className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="font-medium">Last update: </span>
          {last ? (
            <>
              <span>{last.summary}</span>
              <span className="text-muted-foreground"> · {[last.by, whenLabel(last.at)].filter(Boolean).join(" · ")}</span>
            </>
          ) : (
            <span className="text-muted-foreground">nothing logged yet (the log starts with the next change)</span>
          )}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-xs text-brand">
          {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          All changes
        </span>
      </button>
      {open && (
        <ol className="mt-2 space-y-2 border-t pt-2">
          {isLoading && <li className="text-xs text-muted-foreground">Loading…</li>}
          {data && !data.activity.length && <li className="text-xs text-muted-foreground">No changes logged yet.</li>}
          {data?.activity.map((a) => (
            <li key={a.id} className="text-sm">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span
                  className={cn(
                    "rounded px-1.5 py-px text-[10px] font-semibold uppercase",
                    a.kind === "stage" ? "bg-brand/15 text-brand" : "bg-muted text-muted-foreground",
                  )}
                >
                  {a.kind === "stage" ? "Moved" : a.kind === "created" ? "Created" : "Edited"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {new Date(a.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  {a.by ? ` · ${a.by}` : ""}
                </span>
              </div>
              <p className="mt-0.5">{a.kind === "edit" && a.note ? a.note : a.summary}</p>
              {a.changes.length > 0 && (
                <ul className="mt-0.5 space-y-0.5 text-xs text-muted-foreground">
                  {a.changes.map((c) => (
                    <li key={c.field}>
                      <span className="font-medium text-foreground/80">{c.label}:</span> {short(c.from)} → {short(c.to)}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
