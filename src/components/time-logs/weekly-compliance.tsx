"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Copy, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { LoadingPlaceholder } from "@/components/ui/loading-placeholder";
import { addDays, groupText, isCompliant, type LeadGroup } from "@/lib/hours/weekly-compliance";
import { cn } from "@/lib/utils";

type Data = { week: string; label: string; complete: boolean; total: number; onTrack: number; groups: LeadGroup[] };
type SendResult = { lead: string; to: string | null; sent: boolean; reason?: string };

const fmt = (n: number) => `${Math.round(n * 100) / 100}`;

/**
 * One week's hours per person against 8 h × workdays, grouped by each
 * person's lead (org chart), with an email or a copy-paste summary per lead.
 */
export function WeeklyCompliance() {
  const initial = useSearchParams().get("week");
  const [week, setWeek] = useState<string | null>(initial);
  const [confirm, setConfirm] = useState<LeadGroup[] | null>(null);

  const { data, isLoading, error } = useQuery<Data>({
    queryKey: ["weekly-compliance", week],
    queryFn: async () => {
      const res = await fetch(`/api/hours/weekly-compliance${week ? `?week=${week}` : ""}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not load the week");
      return json;
    },
  });

  const send = useMutation({
    mutationFn: async (groupKeys: string[]) => {
      const res = await fetch("/api/hours/weekly-compliance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ week: data!.week, groupKeys }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not send");
      return json.results as SendResult[];
    },
    onSuccess: (results) => {
      const sent = results.filter((r) => r.sent);
      const not = results.filter((r) => !r.sent);
      if (sent.length) toast.success(`Sent to ${sent.map((r) => r.lead).join(", ")}`);
      if (not.length) toast.error(`Not sent: ${not.map((r) => `${r.lead} (${r.reason ?? "failed"})`).join("; ")}`);
      setConfirm(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <LoadingPlaceholder />;
  if (error || !data) return <p className="p-6 text-sm text-red-500">{(error as Error)?.message ?? "No data"}</p>;

  const withGaps = data.groups.filter((g) => g.lead && g.short > 0);
  const copy = async (g: LeadGroup) => {
    await navigator.clipboard.writeText(groupText(g, data.week));
    toast.success("Copied, ready to paste in Slack");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
        <div className="inline-flex items-center gap-1">
          <Button size="icon" variant="ghost" aria-label="Previous week" onClick={() => setWeek(addDays(data.week, -7))}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-36 text-center text-sm font-semibold">Week of {data.label}</span>
          <Button size="icon" variant="ghost" aria-label="Next week" onClick={() => setWeek(addDays(data.week, 7))}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <span className={cn("text-sm", data.onTrack < data.total ? "text-red-500" : "text-emerald-600")}>
          {data.onTrack}/{data.total} on track
        </span>
        {!data.complete && <span className="text-xs text-muted-foreground">Week in progress: counts workdays up to today</span>}
        <Button
          variant="brand"
          className="ml-auto rounded-full"
          disabled={!withGaps.length || send.isPending}
          onClick={() => setConfirm(withGaps)}
        >
          <Send className="size-4" /> Email leads with gaps ({withGaps.length})
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Expected = 8 h per workday (each person&apos;s holidays excluded); logged PTO counts. Teams are the Team org chart&apos;s areas;
        each goes to the person heading it, and the team leads go to their own lead.
      </p>

      {data.groups.map((g) => (
        <section key={g.key} className="rounded-xl border bg-card">
          <header className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
            <h2 className="text-sm font-bold">
              {g.label}
              <span className="ml-1.5 font-normal text-muted-foreground">{g.lead ? `· goes to ${g.lead.name}` : "· nobody to send to"}</span>
            </h2>
            <span className={cn("text-xs", g.short ? "text-red-500" : "text-emerald-600")}>
              {g.short ? `${g.short} missing hours` : "All on track"}
            </span>
            <div className="ml-auto flex gap-1">
              <Button size="sm" variant="outline" onClick={() => copy(g)}>
                <Copy className="size-3.5" /> Copy
              </Button>
              {g.lead && (
                <Button size="sm" variant="outline" disabled={send.isPending || !g.lead.email} onClick={() => setConfirm([g])}>
                  <Mail className="size-3.5" /> Email {g.lead.name.split(" ")[0]}
                </Button>
              )}
            </div>
          </header>
          <div className="overflow-x-auto">
            {/* Fixed column widths so every team's table lines up with the others. */}
            <table className="w-full min-w-[640px] table-fixed text-sm">
              <colgroup>
                <col />
                <col className="w-24" />
                <col className="w-20" />
                <col className="w-24" />
                <col className="w-32" />
                <col className="w-36" />
              </colgroup>
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2 font-bold">Person</th>
                  <th className="px-3 py-2 text-right font-bold">Logged</th>
                  <th className="px-3 py-2 text-right font-bold">PTO</th>
                  <th className="px-3 py-2 text-right font-bold">Expected</th>
                  <th className="px-3 py-2 text-right font-bold">Status</th>
                  <th className="px-4 py-2 text-right font-bold">Days under 8 h</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.userId} className="border-t">
                    <td className="truncate px-4 py-2 font-medium">{r.name}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt(r.logged)} h</td>
                    <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{r.pto ? `${fmt(r.pto)} h` : "–"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt(r.expected)} h</td>
                    <td
                      className={cn(
                        "px-3 py-2 text-right font-semibold tabular-nums",
                        isCompliant(r) ? "text-emerald-600" : "text-red-500",
                      )}
                    >
                      {isCompliant(r) ? "On track" : `${fmt(r.gap)} h short`}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.shortDays || "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Email the week of {data.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              Each lead gets their team&apos;s table, with replies going to you:{" "}
              {confirm?.map((g) => `${g.lead?.name} for ${g.label} (${g.lead?.email ?? "no email"})`).join(", ")}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={send.isPending}
              onClick={(e) => {
                e.preventDefault();
                send.mutate(confirm!.map((g) => g.key));
              }}
            >
              {send.isPending ? "Sending…" : "Send"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
