"use client";

import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChevronDown, Download, FileSpreadsheet, Loader2, Sheet as SheetIcon, X } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, LabelList } from "recharts";
import {
  clientLabel,
  computeKpis,
  topMembers,
  topClients,
  buildHeatmap,
  filterSummary,
  buildCategoryQuery,
  fmtHM,
  buildAgencyBreakdown,
  isTimeOff,
  type Summary,
  type InternalBreakdownRow,
} from "@/lib/hours/dashboard-utils";
import { DatePicker } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";
import { DailyHoursHeatmap } from "@/components/admin/daily-hours-heatmap";
import { HoursAiReport } from "@/components/admin/hours-ai-report";
import { RangeScopeDetail } from "@/components/admin/hours-entries-table";
import { AgencyHoursBreakdown, DeptScopeToggle } from "@/components/admin/marketfoundry-hours-breakdown";

function isoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function currentMonthRange(): { from: string; to: string } {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: isoDate(first), to: isoDate(last) };
}

// Locale-aware number grouping (thousands separator + decimal per viewer locale).
// Safe from hydration mismatch: the dashboard body only renders client-side, after data loads.
function fmtNum(n: number): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

const CARD = "rounded-xl border border-stone-200 bg-card p-4 dark:border-zinc-800";
const TOOLTIP_STYLE = {
  background: "var(--popover, var(--background))",
  border: "1px solid var(--border)",
  borderRadius: "0.5rem",
  fontSize: 12,
} as const;

function MultiSelect({
  label,
  items,
  selected,
  onToggle,
}: {
  label: string;
  items: { id: string; label: string; internal?: boolean }[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const count = selected.length;
  return (
    <div className="relative">
      <Button
        variant={count > 0 ? "default" : "outline"}
        size="sm"
        className="gap-1"
        onClick={() => setOpen((o) => !o)}
      >
        {label}
        {count > 0 ? ` (${count})` : ""}
        <ChevronDown className="size-3" />
      </Button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full z-50 mt-1 max-h-64 w-56 overflow-y-auto rounded-md border border-border bg-background p-1 shadow-lg">
            {items.map((it) => {
              const active = selected.includes(it.id);
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => onToggle(it.id)}
                  className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs transition-colors hover:bg-muted/50 ${
                    active ? "text-brand" : "text-muted-foreground"
                  }`}
                >
                  <Checkbox checked={active} className="size-3.5" tabIndex={-1} />
                  <span className="truncate">{it.label}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export function HoursDashboard() {
  const initial = useMemo(() => currentMonthRange(), []);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [pivot, setPivot] = useState<"member" | "client">("client");
  const [deptScope, setDeptScope] = useState<"all" | "internal">("all");
  const [memberFilter, setMemberFilter] = useState<string[]>([]);
  const [teamFilter, setTeamFilter] = useState<string[]>([]);
  const [clientFilter, setClientFilter] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [exportingSheet, setExportingSheet] = useState(false);

  const { data, isLoading, error } = useQuery<
    Summary & { departmentBreakdown?: { rows: InternalBreakdownRow[] } }
  >({
    queryKey: ["hours-summary", from, to, categoryFilter],
    queryFn: async () => {
      const res = await fetch(`/api/hours/summary?from=${from}&to=${to}${buildCategoryQuery(categoryFilter)}`);
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to load summary");
      return res.json();
    },
  });

  const { data: clientList } = useQuery<{ clientIdCode: string; clientName: string }[]>({
    queryKey: ["clients-list"],
    queryFn: async () => {
      const res = await fetch("/api/clients/list");
      if (!res.ok) return [];
      return res.json();
    },
  });
  const clientNameMap = useMemo(
    () => new Map((clientList ?? []).map((c) => [c.clientIdCode, c.clientName])),
    [clientList],
  );

  // People picked directly plus everyone on the picked teams.
  const members = useMemo(() => {
    if (!teamFilter.length) return memberFilter;
    const ids = new Set(memberFilter);
    for (const t of data?.teams ?? []) if (teamFilter.includes(t.key)) t.userIds.forEach((id) => ids.add(id));
    return [...ids];
  }, [memberFilter, teamFilter, data]);

  const filtered = useMemo<Summary>(
    () => (data ? filterSummary(data, members, clientFilter) : { byMember: [], byClient: [], categories: [] }),
    [data, members, clientFilter],
  );
  const kpis = useMemo(() => computeKpis(filtered), [filtered]);
  // Everyone on the team shows, at 0 h when they logged nothing (not when a client or department filter is on).
  const memberBars = useMemo(() => {
    const bars = topMembers(filtered, filtered.byMember.length);
    if (clientFilter.length || categoryFilter.length) return bars;
    const have = new Set(bars.map((b) => b.key));
    const zeros = (data?.team ?? [])
      .filter((t) => !have.has(t.userId) && (!members.length || members.includes(t.userId)))
      .map((t) => ({ key: t.userId, label: t.name ?? t.email, hours: 0, timeOff: 0 }));
    return [...bars, ...zeros];
  }, [filtered, data, clientFilter, categoryFilter, members]);
  const clientBars = useMemo(() => topClients(filtered, filtered.byClient.length), [filtered]);
  const heat = useMemo(() => buildHeatmap(filtered), [filtered]);
  const maxHeat = useMemo(
    () => Math.max(1, ...heat.members.flatMap((m) => heat.clients.map((c) => heat.cell(m.userId, c.code)))),
    [heat],
  );
  // Department breakdown: every client's hours, or only 1o8's own; follows the member and client filters.
  const mfBreakdown = useMemo(() => {
    let rows = data?.departmentBreakdown?.rows ?? [];
    if (deptScope === "internal") rows = rows.filter((r) => r.clientIdCode === "INTERNAL");
    if (members.length > 0) {
      const allowed = new Set(members);
      rows = rows.filter((r) => allowed.has(r.userId));
    }
    if (clientFilter.length > 0) {
      const allowed = new Set(clientFilter);
      rows = rows.filter((r) => allowed.has(r.clientIdCode ?? ""));
    }
    // Same member × department may come from several clients: merge them.
    const merged = new Map<string, InternalBreakdownRow>();
    for (const r of rows) {
      const k = `${r.userId}|${r.category ?? ""}`;
      const cur = merged.get(k);
      if (cur) merged.set(k, { ...cur, hours: Math.round((cur.hours + r.hours) * 100) / 100, entries: cur.entries + r.entries });
      else merged.set(k, { ...r });
    }
    return buildAgencyBreakdown([...merged.values()], kpis.totalHours);
  }, [data?.departmentBreakdown?.rows, deptScope, members, clientFilter, kpis.totalHours]);

  function toggle(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  function toggleIn(list: string[], set: (v: string[]) => void, id: string) {
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }
  function clearFilters() {
    setMemberFilter([]);
    setTeamFilter([]);
    setClientFilter([]);
    setCategoryFilter([]);
  }

  // Mirrors every dashboard filter so the export matches what's on screen.
  function exportQuery(): string {
    const p = new URLSearchParams({ from, to });
    members.forEach((id) => p.append("userId", id));
    clientFilter.forEach((c) => p.append("client", c));
    categoryFilter.forEach((c) => p.append("category", c));
    return p.toString();
  }

  async function handleExport() {
    setExporting(true);
    const toastId = toast.loading("Preparing export…");
    try {
      const res = await fetch(`/api/hours/admin-export?${exportQuery()}`);
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || `Request failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `team_hours_${from}_${to}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Exported team hours", { id: toastId });
    } catch (err) {
      toast.error(`Export failed: ${err instanceof Error ? err.message : "Unknown error"}`, { id: toastId });
    } finally {
      setExporting(false);
    }
  }

  async function handleExportToSheet() {
    setExportingSheet(true);
    const toastId = toast.loading("Saving to Google Sheets…");
    try {
      const res = await fetch(`/api/hours/admin-export?${exportQuery()}`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
      toast.success(`Saved ${json.count} entries to Google Sheets`, {
        id: toastId,
        action: { label: "Open", onClick: () => window.open(json.sheetUrl, "_blank", "noopener") },
        duration: 12000,
      });
    } catch (err) {
      toast.error(
        `Failed to save to Sheets: ${err instanceof Error ? err.message : "Unknown error"}`,
        { id: toastId },
      );
    } finally {
      setExportingSheet(false);
    }
  }

  const exportBusy = exporting || exportingSheet;
  const hasFilters = memberFilter.length + teamFilter.length + clientFilter.length + categoryFilter.length > 0;
  const empty = !isLoading && !error && filtered.byMember.length === 0 && filtered.byClient.length === 0;

  return (
    <div className="space-y-6">
      {/* Controls — single row, pinned below the top nav */}
      <div className="sticky top-0 z-30 flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
        <DatePicker value={from} onChange={(v) => v && setFrom(v)} className="h-8 w-40" />
        <DatePicker value={to} onChange={(v) => v && setTo(v)} className="h-8 w-40" />
        {data && (
          <>
            {(data.teams?.length ?? 0) > 0 && (
              <MultiSelect
                label="Teams"
                items={(data.teams ?? []).map((t) => ({ id: t.key, label: `${t.label} (${t.userIds.length})` }))}
                selected={teamFilter}
                onToggle={(id) => toggleIn(teamFilter, setTeamFilter, id)}
              />
            )}
            <MultiSelect
              label="Members"
              items={[
                ...data.byMember.map((m) => ({ id: m.userId, label: m.name ?? m.email })),
                ...(data.team ?? [])
                  .filter((t) => !data.byMember.some((m) => m.userId === t.userId))
                  .map((t) => ({ id: t.userId, label: `${t.name ?? t.email} (0 h)` })),
              ]}
              selected={memberFilter}
              onToggle={(id) => toggleIn(memberFilter, setMemberFilter, id)}
            />
            <MultiSelect
              label="Clients"
              items={data.byClient.map((c) => ({ id: c.clientIdCode, label: clientLabel(c.clientIdCode) }))}
              selected={clientFilter}
              onToggle={(id) => toggleIn(clientFilter, setClientFilter, id)}
            />
            <MultiSelect
              label="Departments"
              items={data.categories.map((c) => ({ id: c, label: c }))}
              selected={categoryFilter}
              onToggle={(id) => toggleIn(categoryFilter, setCategoryFilter, id)}
            />
            {hasFilters && (
              <Button variant="ghost" size="sm" className="gap-1 text-muted-foreground" onClick={clearFilters}>
                <X className="size-3" /> Clear
              </Button>
            )}
          </>
        )}
        <div className="ml-auto">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                disabled={exportBusy || empty}
                className="h-8 rounded-md px-3 text-xs"
                title="Export filtered hours"
              >
                {exportBusy ? (
                  <Loader2 className="size-3.5 mr-1 animate-spin" />
                ) : (
                  <Download className="size-3.5 mr-1" />
                )}
                {exporting ? "Exporting…" : exportingSheet ? "Saving to Sheets…" : "Export"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuItem onClick={handleExport} disabled={exportBusy}>
                <FileSpreadsheet className="size-3.5 mr-2" />
                <div className="flex flex-col">
                  <span>Download as Excel</span>
                  <span className="text-[10px] text-muted-foreground">.xlsx file, current dates + filters</span>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportToSheet} disabled={exportBusy}>
                <SheetIcon className="size-3.5 mr-2" />
                <div className="flex flex-col">
                  <span>Save to Google Sheets</span>
                  <span className="text-[10px] text-muted-foreground">→ 1o8_Hours_Exports in the shared Drive</span>
                </div>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {error ? (
        <p className="text-sm text-destructive">{(error as Error).message}</p>
      ) : isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : empty ? (
        <p className="text-sm text-muted-foreground">No hours logged in this range.</p>
      ) : (
        <>
          <HoursAiReport from={from} to={to} />

          {/* KPI tiles — PTO / holidays are time off, not work for a client */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              { label: "Worked hours", value: fmtHM(kpis.workedHours), hint: `${fmtHM(kpis.totalHours)} logged in all` },
              { label: "Time off", value: fmtHM(kpis.timeOffHours), hint: "PTO and holidays" },
              { label: "Active members", value: fmtNum(kpis.activeMembers) },
              { label: "Active clients", value: fmtNum(kpis.activeClients), hint: "1o8's own time not counted" },
              { label: "Avg worked / member", value: fmtHM(kpis.avgHoursPerMember) },
            ].map((k) => (
              <div key={k.label} className={CARD}>
                <div className="text-[10px] font-bold uppercase text-muted-foreground">{k.label}</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{k.value}</div>
                {k.hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{k.hint}</div>}
              </div>
            ))}
          </div>

          {/* Two bar charts: members (worked + time off in gray), clients (PTO is not a client) */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <TeamHours bars={memberBars} teams={data?.teams ?? []} />
              <MemberHours bars={memberBars} showOff={kpis.timeOffHours > 0} />
            </div>
            {[
              { title: "Hours by client", note: null, bars: clientBars, stacked: false },
            ].map((chart) => (
              <div key={chart.title} className={CARD}>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <div className="text-sm font-medium">{chart.title}</div>
                  {chart.note && <div className="text-[11px] text-muted-foreground">{chart.note}</div>}
                </div>
                {chart.bars.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">No data</p>
                ) : (
                  <ResponsiveContainer width="100%" height={Math.max(120, chart.bars.length * 34)}>
                    <BarChart
                      layout="vertical"
                      data={chart.bars.map((b) => ({
                        ...b,
                        timeOff: b.timeOff ?? 0,
                        text: b.timeOff ? `${fmtHM(b.hours)} + ${fmtHM(b.timeOff)} off` : fmtHM(b.hours),
                      }))}
                      margin={{ left: 8, right: chart.stacked ? 96 : 40 }}
                    >
                      <XAxis type="number" hide />
                      <YAxis
                        type="category"
                        dataKey="label"
                        width={120}
                        tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(v, name) => [fmtHM(Number(v)), name === "timeOff" ? "Time off" : "Worked"]}
                        contentStyle={TOOLTIP_STYLE}
                        labelStyle={{ color: "var(--muted-foreground)" }}
                        itemStyle={{ color: "var(--foreground)" }}
                        cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                      />
                      <Bar dataKey="hours" stackId="h" radius={chart.stacked ? 0 : [0, 4, 4, 0]}>
                        {chart.bars.map((b) => (
                          <Cell key={b.key} fill={b.key === "INTERNAL" ? "var(--brand)" : "var(--chart-1)"} />
                        ))}
                        {!chart.stacked && (
                          <LabelList dataKey="text" position="right" fill="var(--muted-foreground)" fontSize={11} />
                        )}
                      </Bar>
                      {chart.stacked && (
                        <Bar dataKey="timeOff" stackId="h" fill="var(--muted-foreground)" fillOpacity={0.35} radius={[0, 4, 4, 0]}>
                          <LabelList dataKey="text" position="right" fill="var(--muted-foreground)" fontSize={11} />
                        </Bar>
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            ))}
          </div>

          {mfBreakdown ? (
            <AgencyHoursBreakdown breakdown={mfBreakdown} scope={deptScope} onScope={setDeptScope} />
          ) : (
            deptScope === "internal" && (
              <div className={CARD}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold">Hours by department</div>
                  <DeptScopeToggle scope={deptScope} onScope={setDeptScope} />
                </div>
                <p className="py-4 text-center text-xs text-muted-foreground">No 1o8 internal hours with these filters.</p>
              </div>
            )
          )}

          {/* Member × client heatmap */}
          {heat.members.length > 0 && heat.clients.length > 0 && (
            <div className={CARD}>
              <div className="mb-3 flex items-center justify-between">
                <div className="text-sm font-medium">Member × client hours</div>
                <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                  <span>{fmtHM(0)}</span>
                  <div
                    className="h-2 w-24 rounded"
                    style={{ background: "linear-gradient(to right, color-mix(in srgb, var(--brand) 6%, transparent), var(--brand))" }}
                  />
                  <span className="tabular-nums">{fmtHM(maxHeat)}</span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <div
                  className="grid w-full gap-1 text-xs"
                  style={{ gridTemplateColumns: `minmax(120px, max-content) repeat(${heat.clients.length}, minmax(2.75rem, 1fr))` }}
                >
                  <div />
                  {heat.clients.map((c) => {
                    const name = c.code === "INTERNAL" ? "1o8" : c.code === "PTO" ? "PTO" : (clientNameMap.get(c.code) ?? c.code);
                    return (
                      <div
                        key={c.code}
                        className={`flex flex-col items-center justify-end gap-0.5 px-0.5 pb-1 text-center ${c.code === "INTERNAL" ? "text-brand" : "text-muted-foreground"}`}
                      >
                        <span className="text-[9px] font-semibold leading-tight" title={name}>{name}</span>
                        <span className="text-[8px] font-medium leading-tight opacity-70">{c.code}</span>
                      </div>
                    );
                  })}
                  {heat.members.map((m) => (
                    <Fragment key={m.userId}>
                      <div className="truncate pr-2 text-[11px] font-medium text-muted-foreground">{m.label}</div>
                      {heat.clients.map((c) => {
                        const v = heat.cell(m.userId, c.code);
                        const pct = Math.round((v / maxHeat) * 100);
                        return (
                          <div
                            key={c.code}
                            title={`${m.label} × ${c.label}: ${fmtHM(v)}`}
                            className="flex h-8 items-center justify-center rounded border border-stone-200 text-[9px] font-medium tabular-nums text-foreground/80 dark:border-zinc-800"
                            style={{
                              backgroundColor: v > 0 ? `color-mix(in srgb, var(--brand) ${pct}%, transparent)` : "transparent",
                            }}
                          >
                            {v > 0 ? fmtHM(v) : ""}
                          </div>
                        );
                      })}
                    </Fragment>
                  ))}
                </div>
              </div>
            </div>
          )}

          <DailyHoursHeatmap from={from} to={to} categories={categoryFilter} clientNameMap={clientNameMap} />

          {/* Date-range scope detail — same layout as day detail */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold">Entries {pivot === "client" ? "by client" : "by member"}</div>
              <div className="flex gap-1">
                <Button variant={pivot === "client" ? "default" : "outline"} size="sm" onClick={() => { setPivot("client"); setExpanded(new Set()); }}>
                  By client
                </Button>
                <Button variant={pivot === "member" ? "default" : "outline"} size="sm" onClick={() => { setPivot("member"); setExpanded(new Set()); }}>
                  By member
                </Button>
              </div>
            </div>
            {pivot === "client"
              ? [...filtered.byClient].sort((a, b) => Number(isTimeOff(a.clientIdCode)) - Number(isTimeOff(b.clientIdCode))).map((c) => (
                  <RangeScopeDetail
                    key={c.clientIdCode}
                    label={clientLabel(c.clientIdCode)}
                    brand={c.clientIdCode === "INTERNAL"}
                    from={from}
                    to={to}
                    hours={c.totalHours}
                    clientIdCode={c.clientIdCode}
                    categories={categoryFilter}
                    open={expanded.has(c.clientIdCode)}
                    onToggle={() => toggle(c.clientIdCode)}
                    showMember
                    showClient={false}
                    editable={false}
                    onlyMembers={members}
                  />
                ))
              : filtered.byMember.map((m) => (
                  <RangeScopeDetail
                    key={m.userId}
                    label={m.name ?? m.email}
                    from={from}
                    to={to}
                    hours={m.totalHours}
                    userId={m.userId}
                    categories={categoryFilter}
                    open={expanded.has(m.userId)}
                    onToggle={() => toggle(m.userId)}
                    showMember={false}
                    showClient
                    editable={false}
                    onlyClients={clientFilter}
                  />
                ))}
          </div>
        </>
      )}
    </div>
  );
}


/**
 * Hours by member as a list: every person with their hours written out (no
 * hovering), worked plus time off, and 0 h in red for people who logged nothing.
 */
function MemberHours({ bars, showOff }: { bars: { key: string; label: string; hours: number; timeOff?: number }[]; showOff: boolean }) {
  const max = Math.max(1, ...bars.map((b) => b.hours + (b.timeOff ?? 0)));
  return (
    <div className={CARD}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <div className="text-sm font-medium">Hours by member</div>
        <div className="text-[11px] text-muted-foreground">
          {bars.length} people{showOff ? " · gray = time off" : ""}
        </div>
      </div>
      {bars.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">No data</p>
      ) : (
        <ul className="space-y-1.5">
          {bars.map((b) => {
            const off = b.timeOff ?? 0;
            const none = b.hours + off === 0;
            return (
              <li key={b.key} className="grid grid-cols-[8.5rem_1fr_auto] items-center gap-2 text-xs">
                <span className="truncate text-muted-foreground" title={b.label}>
                  {b.label}
                </span>
                <span className="flex h-3 overflow-hidden rounded-full bg-muted/40">
                  <span className="h-full bg-[var(--chart-1)]" style={{ width: `${(b.hours / max) * 100}%` }} />
                  {off > 0 && <span className="h-full bg-muted-foreground/35" style={{ width: `${(off / max) * 100}%` }} />}
                </span>
                <span className={cn("w-28 text-right tabular-nums", none ? "font-semibold text-red-500" : "text-foreground")}>
                  {fmtHM(b.hours)}
                  {off > 0 && <span className="text-muted-foreground"> + {fmtHM(off)} off</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}


/**
 * Hours split by team (each lead's people, from the Team org chart): worked,
 * time off, people and how many logged nothing.
 */
function TeamHours({
  bars,
  teams,
}: {
  bars: { key: string; label: string; hours: number; timeOff?: number }[];
  teams: { key: string; label: string; userIds: string[] }[];
}) {
  if (!teams.length || !bars.length) return null;
  const teamOf = new Map<string, string>();
  for (const t of teams) for (const id of t.userIds) teamOf.set(id, t.key);
  const rows = teams
    .map((t) => {
      const mine = bars.filter((b) => teamOf.get(b.key) === t.key);
      return {
        key: t.key,
        label: t.label,
        people: mine.length,
        worked: mine.reduce((a, b) => a + b.hours, 0),
        off: mine.reduce((a, b) => a + (b.timeOff ?? 0), 0),
        zero: mine.filter((b) => b.hours + (b.timeOff ?? 0) === 0).length,
      };
    })
    .filter((r) => r.people > 0)
    .sort((a, b) => b.worked - a.worked);
  const max = Math.max(1, ...rows.map((r) => r.worked + r.off));
  return (
    <div className={CARD}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <div className="text-sm font-medium">Hours by team</div>
        <div className="text-[11px] text-muted-foreground">Lead from the Team org chart</div>
      </div>
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-[8.5rem_1fr_auto] items-center gap-2 text-xs">
            <span className="truncate text-muted-foreground" title={r.label}>
              {r.label}
            </span>
            <span className="flex h-3 overflow-hidden rounded-full bg-muted/40">
              <span className="h-full bg-brand" style={{ width: `${(r.worked / max) * 100}%` }} />
              {r.off > 0 && <span className="h-full bg-muted-foreground/35" style={{ width: `${(r.off / max) * 100}%` }} />}
            </span>
            <span className="w-36 text-right tabular-nums">
              {fmtHM(r.worked)}
              <span className="text-muted-foreground">
                {" "}
                · {r.people} {r.people === 1 ? "person" : "people"}
              </span>
              {r.zero > 0 && <span className="font-semibold text-red-500"> · {r.zero} at 0</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
