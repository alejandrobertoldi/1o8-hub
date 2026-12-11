"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MyDashboardPayload } from "@/lib/my-dashboard/types";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { FlapClock } from "./flap-clock";

// Same initials rule as the top-nav user menu.
const initials = (s: string) => s.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);

export type Focus = "overdue" | "today" | "week" | "alerts" | null;

function syncTone(lastSuccessAt: string | null): { label: string; cls: string } {
  if (!lastSuccessAt) return { label: "Asana never synced", cls: "text-brand-red" };
  const mins = Math.round((Date.now() - new Date(lastSuccessAt).getTime()) / 60_000);
  const label = mins < 60 ? `Asana synced ${mins} min ago` : `Asana synced ${Math.round(mins / 60)} h ago`;
  return { label, cls: mins > 360 ? "text-brand-red" : mins > 60 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground" };
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}


const lastSyncLabel = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** Manual Asana refresh: one run per hour shared by the whole team (the server enforces it). */
function SyncAsanaButton({ nextAt }: { nextAt: string | null }) {
  const qc = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const sync = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/me/asana-sync", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (res.status === 429) throw new Error(`Asana was synced recently. Next sync at ${timeOf(body.nextAt)}.`);
      if (!res.ok) throw new Error(body.error ?? "Asana sync failed");
      return body as { open: number };
    },
    onSuccess: (r) => toast.success(`Asana synced: ${r.open} open tasks`),
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ["me-dashboard"] }),
  });
  const locked = !!nextAt && Date.parse(nextAt) > now;
  return (
    <Button type="button" variant={locked ? "outline" : "brand"} onClick={() => sync.mutate()} disabled={locked || sync.isPending}
      title={locked ? `Synced recently. Next sync at ${timeOf(nextAt!)} (once an hour for the whole team).` : "Pull the latest tasks from Asana"}
      className="h-11 gap-2 px-4">
      <RefreshCw className={`size-4 ${sync.isPending ? "animate-spin" : ""}`} />
      {sync.isPending ? "Syncing…" : locked ? `Next Asana sync ${timeOf(nextAt!)}` : "Sync Asana"}
    </Button>
  );
}

export function HeaderStrip({ data, onFocus, picker }: { data: MyDashboardPayload; onFocus: (f: Focus) => void; picker?: ReactNode }) {
  const g = data.tasks.data;
  const counters: { key: Exclude<Focus, null>; label: string; value: number | null }[] = [
    { key: "overdue", label: "Overdue", value: g ? g.overdue.length : null },
    { key: "today", label: "Due today", value: g ? g.today.length : null },
    { key: "week", label: "This week", value: g ? g.week.length : null },
    { key: "alerts", label: "Alerts", value: data.alerts.data ? data.alerts.data.length + (data.reviews.data?.length ?? 0) : null },
  ];
  const sync = data.sync.connected ? syncTone(data.sync.lastSuccessAt) : { label: "Asana not connected", cls: "text-brand-red" };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Avatar className="size-12">
            <AvatarImage src={data.person.image ?? undefined} alt="" />
            <AvatarFallback className="text-sm">{initials(data.person.name ?? data.person.email)}</AvatarFallback>
          </Avatar>
          <div>
            <div className="text-sm text-muted-foreground" suppressHydrationWarning>{greeting()}, {(data.person.name ?? data.person.email).split(/[ @]/)[0]}</div>
            <h2 className="text-2xl font-semibold">{data.person.name ?? data.person.email}</h2>
            {!data.sync.connected && <span className="text-xs text-brand-red">Asana not connected</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {picker}
          {data.sync.connected && (
            <div className="flex flex-col items-center gap-1">
              <SyncAsanaButton nextAt={data.sync.nextManualAt} />
              <span className={`text-xs ${sync.cls}`} title={data.sync.lastError ?? sync.label} suppressHydrationWarning>
                {data.sync.lastSuccessAt ? `Last sync ${lastSyncLabel(data.sync.lastSuccessAt)}` : "Asana never synced"}
              </span>
            </div>
          )}
          <FlapClock />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {counters.map((c) => (
          <button key={c.key} type="button" onClick={() => onFocus(c.key)}
            className="rounded-lg border bg-card p-3 text-left transition-colors hover:border-brand">
            <div className="text-xs text-muted-foreground">{c.label}</div>
            <div className={`text-2xl font-semibold tabular-nums ${c.key === "overdue" && c.value ? "text-brand-red" : ""}`}>{c.value ?? "—"}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
