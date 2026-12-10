"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  ExternalLink,
  FileUp,
  Layers,
  List,
  Plus,
  User,
} from "lucide-react";
import { PageMetaSlot } from "@/components/layout/page-header-slot";
import { BetaPill } from "@/components/ui/beta-pill";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DeleteConfirmDialog } from "@/components/ui/delete-confirm-dialog";
import {
  CLOSED_STAGES,
  OPEN_STAGES,
  isOpenStage,
  lostReasonLabel,
  pipelineTotals,
  stageLabel,
  type OpportunityView,
  type StageId,
} from "@/lib/new-business";
import { cn } from "@/lib/utils";
import { DealDialog, type Owner, type formBody } from "./deal-dialog";
import {
  daysSince,
  dealValue,
  money,
  quoteStatusTone,
  shortDate,
  today,
} from "./format";
import { ImportDialog } from "./import-dialog";
import { MoveDialog, type MoveBody, type PendingMove } from "./move-dialog";
import { ServicePipeline, WinLoss } from "./service-pipeline";
import { MissingQuotes, missingQuote, WaitingQuotes, waitingQuote } from "./missing-quotes";
import { QuoteQuestions } from "./quote-questions";
import { ScopeRules } from "./scope-rules";
import { whenLabel } from "./activity-log";
import { QuotesToLink } from "./quotes-to-link";

type Data = { opportunities: OpportunityView[]; owners: Owner[] };
type View = "board" | "list";
type SortKey =
  | "prospectName"
  | "stage"
  | "ownerName"
  | "monthlyFee"
  | "oneTimeFee"
  | "firstYearValue"
  | "probability"
  | "nextStepDate"
  | "lastTouchDate";

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Something went wrong");
  return json;
}

export function PipelineBoard() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery<Data>({
    queryKey: ["new-business"],
    queryFn: () => send("/api/new-business", "GET"),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["new-business"] });
    qc.invalidateQueries({ queryKey: ["new-business-quotes"] });
  };

  const [editing, setEditing] = useState<OpportunityView | "new" | null>(null);
  const [deleting, setDeleting] = useState<OpportunityView | null>(null);
  const [importing, setImporting] = useState(false);
  const [closedTab, setClosedTab] = useState<StageId>("won");
  const [view, setView] = useState<View>("board");
  const [tab, setTab] = useState<"pipeline" | "insights">("pipeline");
  const [owner, setOwner] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({
    key: "nextStepDate",
    asc: true,
  });

  const all = data?.opportunities ?? [];
  const opps = owner
    ? all.filter((o) => (owner === "none" ? !o.ownerId : o.ownerId === owner))
    : all;

  const save = useMutation({
    mutationFn: (body: ReturnType<typeof formBody>) =>
      editing === "new"
        ? send("/api/new-business", "POST", body)
        : send(
            `/api/new-business/${(editing as OpportunityView).id}`,
            "PATCH",
            body,
          ),
    onSuccess: () => {
      toast.success(editing === "new" ? "Deal added" : "Deal saved");
      setEditing(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const move = useMutation({
    mutationFn: ({ id, body }: { id: string; body: MoveBody }) =>
      send(`/api/new-business/${id}`, "PATCH", body),
    onSuccess: (_d, v) => {
      toast.success(`Moved to ${stageLabel(v.body.stage)}`);
      setPendingMove(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => send(`/api/new-business/${id}`, "DELETE"),
    onSuccess: () => {
      toast.success("Deal deleted");
      setDeleting(null);
      setEditing(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const unlink = useMutation({
    mutationFn: (quoteId: string) =>
      send(`/api/new-business/quotes/${quoteId}`, "PATCH", { dealId: null }),
    onSuccess: () => {
      toast.success("Quote unlinked; it's under Quotes to link");
      setEditing(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const totals = pipelineTotals(opps);
  const hoursTotal = opps.reduce((a, o) => a + o.hours, 0);
  const open = opps.filter((o) => isOpenStage(o.stage));
  const overdue = open.filter(
    (o) => o.nextStepDate && o.nextStepDate < today(),
  ).length;
  const noNextStep = open.filter((o) => !o.nextStep).length;
  const closed = opps.filter((o) => o.stage === closedTab);

  const order = (o: OpportunityView) =>
    sort.key === "stage"
      ? OPEN_STAGES.findIndex((s) => s.id === o.stage)
      : o[sort.key];
  const sorted = [...open].sort((a, b) => {
    const x = order(a);
    const y = order(b);
    if (x == null || x === "") return 1;
    if (y == null || y === "") return -1;
    const c =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x).localeCompare(String(y));
    return sort.asc ? c : -c;
  });

  return (
    <div className="space-y-6">
      <PageMetaSlot>
        <h1
          className="flex items-center gap-3 text-[2.2rem] font-[family-name:var(--font-outfit)] tracking-tighter leading-none"
          aria-label="New Business"
        >
          <span>
            <span className="font-bold text-sidebar-foreground">New</span>
            <span className="font-normal text-brand">Business</span>
          </span>
          <BetaPill className="text-[10px]" />
        </h1>
      </PageMetaSlot>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Every 1O8 prospect and pitch, from lead to signed. Quotient quotes
          land on their deal. Each deal gets a project number (1O87…) the team
          logs pitch hours to.
        </p>
        <div className="flex flex-wrap gap-2 self-start">
          <Button
            variant="outline"
            className="rounded-full"
            onClick={() => setImporting(true)}
          >
            <FileUp className="size-4" /> Import
          </Button>
          <Button
            variant="brand"
            className="rounded-full"
            onClick={() => setEditing("new")}
          >
            <Plus className="size-4" /> Add deal
          </Button>
        </div>
      </div>

      <QuoteQuestions
        onOpenDeal={(id) => {
          const d = all.find((o) => o.id === id);
          if (d) setEditing(d);
        }}
      />

      <div className="flex flex-wrap items-center gap-2 border-b">
        {(
          [
            ["pipeline", "Pipeline & follow-up"],
            ["insights", "Insights"],
          ] as const
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-semibold",
              tab === t
                ? "border-brand text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
        <div className="ml-auto pb-1">
          <select
            aria-label="Owner"
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            className="h-8 rounded-full border border-field-border bg-field-bg px-3 text-xs text-field-text"
          >
            <option value="">Every owner</option>
            {[
              ...new Map(
                all
                  .filter((o) => o.ownerId)
                  .map((o) => [o.ownerId!, o.ownerName ?? "?"]),
              ).entries(),
            ].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
            <option value="none">No owner</option>
          </select>
        </div>
      </div>

      {tab === "insights" ? (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Tile
              label="Open monthly"
              value={`${money(totals.monthly)}/mo`}
              sub={`Weighted ${money(totals.weightedMonthly)}/mo · plus ${money(totals.oneTime)} one-time`}
            />
            <Tile
              label="First-year value"
              value={money(totals.firstYear)}
              sub={`Weighted ${money(totals.weightedFirstYear)} · ${totals.count} open deals`}
            />
            <Tile
              label="Follow-up"
              value={`${overdue} overdue`}
              sub={`${noNextStep} with no next step · ${totals.noValue} with no value · ${totals.estimates} on a default estimate`}
              warn={overdue > 0}
            />
            <Tile
              label="Hours invested"
              value={`${hoursTotal.toLocaleString("en-US", { maximumFractionDigits: 2 })} h`}
              sub="Logged to pitch numbers, all time"
            />
          </div>

          <ServicePipeline deals={opps} />
          <ScopeRules />
          <WinLoss deals={opps} />
        </div>
      ) : (
        <div className="space-y-6">
          <MissingQuotes deals={opps} onOpen={(o) => setEditing(o)} />
          <WaitingQuotes deals={opps} onOpen={(o) => setEditing(o)} />
          <QuotesToLink deals={all} />

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border p-0.5">
              {(
                [
                  ["board", Columns3, "Board"],
                  ["list", List, "List"],
                ] as const
              ).map(([v, Icon, label]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold",
                    view === v
                      ? "bg-brand text-brand-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  <Icon className="size-3.5" /> {label}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="grid gap-3 md:grid-cols-5">
              {OPEN_STAGES.map((s) => (
                <Skeleton key={s.id} className="h-64 rounded-xl" />
              ))}
            </div>
          ) : view === "board" ? (
            <div className="-mx-4 overflow-x-auto px-4 pb-2">
              <div className="grid min-w-[1100px] grid-cols-5 gap-3">
                {OPEN_STAGES.map((s, i) => {
                  const cards = opps
                    .filter((o) => o.stage === s.id)
                    // Newest first: deals that most recently entered this stage on top.
                    .sort(
                      (a, b) =>
                        b.stageChangedAt.localeCompare(a.stageChangedAt) ||
                        b.createdAt.localeCompare(a.createdAt),
                    );
                  const weighted = cards.reduce(
                    (a, o) => a + (o.monthlyFee ?? 0) * o.probability,
                    0,
                  );
                  return (
                    <section
                      key={s.id}
                      className="flex flex-col rounded-xl border bg-muted/30 p-2"
                    >
                      <header className="px-1.5 pb-2 pt-1">
                        <div className="flex items-baseline justify-between">
                          <h2 className="text-xs font-bold uppercase tracking-wider">
                            {s.label}
                          </h2>
                          <span className="text-[11px] text-muted-foreground">
                            {cards.length} · {Math.round(s.probability * 100)}%
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {money(weighted)}/mo weighted
                        </p>
                      </header>
                      <div className="flex flex-1 flex-col gap-2">
                        {cards.length === 0 && (
                          <p className="px-1.5 py-4 text-center text-xs text-muted-foreground">
                            Nothing here
                          </p>
                        )}
                        {cards.map((o) => (
                          <Card
                            key={o.id}
                            o={o}
                            onOpen={() => setEditing(o)}
                            onBack={
                              i > 0
                                ? () =>
                                    setPendingMove({
                                      deal: o,
                                      stage: OPEN_STAGES[i - 1].id,
                                    })
                                : undefined
                            }
                            onNext={
                              i < OPEN_STAGES.length - 1
                                ? () =>
                                    setPendingMove({
                                      deal: o,
                                      stage: OPEN_STAGES[i + 1].id,
                                    })
                                : undefined
                            }
                            busy={move.isPending}
                          />
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full min-w-[1100px] text-left text-sm">
                <thead className="border-b text-[10px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    {(
                      [
                        ["prospectName", "Company"],
                        ["stage", "Stage"],
                        ["ownerName", "Owner"],
                        ["monthlyFee", "Monthly"],
                        ["oneTimeFee", "One-time"],
                        ["firstYearValue", "First year"],
                        ["probability", "Prob."],
                        ["lastTouchDate", "Last touch"],
                        ["nextStepDate", "Next step"],
                      ] as const
                    ).map(([k, label]) => (
                      <th key={k} className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSort((s) => ({
                              key: k,
                              asc: s.key === k ? !s.asc : true,
                            }))
                          }
                          className="font-bold uppercase hover:text-foreground"
                        >
                          {label}
                          {sort.key === k ? (sort.asc ? " ↑" : " ↓") : ""}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {sorted.map((o) => {
                    const late = !!o.nextStepDate && o.nextStepDate < today();
                    return (
                      <tr
                        key={o.id}
                        onClick={() => setEditing(o)}
                        className="cursor-pointer align-top hover:bg-muted/50"
                      >
                        <td className="px-3 py-2">
                          <span className="font-semibold">
                            {o.prospectName}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {[o.contactName, o.services.join(", ")]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {stageLabel(o.stage)}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {o.ownerName ?? "—"}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {o.monthlyFee != null ? money(o.monthlyFee) : "—"}
                          <ValueTag o={o} />
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {o.oneTimeFee != null ? money(o.oneTimeFee) : "—"}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {o.firstYearValue != null
                            ? money(o.firstYearValue)
                            : "—"}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {Math.round(o.probability * 100)}%
                          {o.probabilityOverride != null && (
                            <span
                              title="Set by hand, not the stage's"
                              className="text-amber-600"
                            >
                              *
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {shortDate(o.lastTouchDate)}
                        </td>
                        <td
                          className={cn(
                            "max-w-[22rem] px-3 py-2",
                            late && "text-red-500",
                          )}
                        >
                          {o.nextStep ? (
                            <>
                              <span className="line-clamp-2">{o.nextStep}</span>
                              {o.nextStepDate && (
                                <span className="text-xs font-semibold">
                                  {shortDate(o.nextStepDate)}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-xs font-semibold text-amber-600">
                              No next step
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <section className="rounded-xl border bg-card">
            <div className="flex flex-wrap gap-1 border-b p-2">
              {CLOSED_STAGES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setClosedTab(s.id)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-semibold",
                    closedTab === s.id
                      ? "bg-brand text-brand-foreground"
                      : "text-muted-foreground hover:bg-muted",
                  )}
                >
                  {s.label} ({opps.filter((o) => o.stage === s.id).length})
                </button>
              ))}
            </div>
            {closed.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                No {stageLabel(closedTab).toLowerCase()} deals yet.
              </p>
            ) : (
              <ul className="divide-y">
                {closed.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => setEditing(o)}
                      className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-left text-sm hover:bg-muted/50"
                    >
                      <span className="font-semibold">{o.prospectName}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {o.projectNumber}
                      </span>
                      <span className="text-muted-foreground">
                        {dealValue(o)}
                      </span>
                      {o.quoteNumbers.length > 0 && (
                        <span className="font-mono text-xs text-muted-foreground">
                          {o.quoteNumbers.map((q) => `#${q}`).join(" ")}
                        </span>
                      )}
                      <span className="text-muted-foreground">{o.hours} h</span>
                      {o.stage === "lost" &&
                        (o.lostCategory || o.lostReason) && (
                          <span className="text-muted-foreground">
                            {[lostReasonLabel(o.lostCategory), o.lostReason]
                              .filter(Boolean)
                              .join(": ")}
                          </span>
                        )}
                      {o.revisitDate && (
                        <span className="text-muted-foreground">
                          Revisit {shortDate(o.revisitDate)}
                        </span>
                      )}
                      <span className="ml-auto text-xs text-muted-foreground">
                        {new Date(
                          o.closedAt ?? o.stageChangedAt,
                        ).toLocaleDateString("en-US")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      <DealDialog
        key={editing === "new" ? "new" : (editing?.id ?? "closed")}
        deal={editing}
        owners={data?.owners ?? []}
        saving={save.isPending}
        onClose={() => setEditing(null)}
        onSave={(body) => save.mutate(body)}
        onDelete={(d) => setDeleting(d)}
        onUnlinkQuote={(id) => unlink.mutate(id)}
      />

      <MoveDialog
        key={
          pendingMove ? `${pendingMove.deal.id}:${pendingMove.stage}` : "none"
        }
        move={pendingMove}
        saving={move.isPending}
        onClose={() => setPendingMove(null)}
        onConfirm={(body) =>
          pendingMove && move.mutate({ id: pendingMove.deal.id, body })
        }
      />

      <ImportDialog
        open={importing}
        onClose={() => setImporting(false)}
        onDone={refresh}
      />

      <DeleteConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        title="Delete deal"
        description={
          <>
            Only for an entry added by mistake:{" "}
            <strong>{deleting?.prospectName}</strong> and its stage history go
            away. If hours are already logged to it, mark it Lost or On hold
            instead.
          </>
        }
        pending={remove.isPending}
      />
    </div>
  );
}

function Tile({
  label,
  value,
  sub,
  warn,
}: {
  label: string;
  value: string;
  sub: string;
  warn?: boolean;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          "mt-1 text-2xl font-bold tabular-nums",
          warn && "text-red-500",
        )}
      >
        {value}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

function ValueTag({ o }: { o: OpportunityView }) {
  if (o.valueSource === "default")
    return (
      <span className="ml-1 rounded bg-amber-500/15 px-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
        estimate
      </span>
    );
  if (o.valueSource === "quote")
    return (
      <span className="ml-1 rounded bg-emerald-500/15 px-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
        quote
      </span>
    );
  return null;
}

function Card({
  o,
  onOpen,
  onBack,
  onNext,
  busy,
}: {
  o: OpportunityView;
  onOpen: () => void;
  onBack?: () => void;
  onNext?: () => void;
  busy: boolean;
}) {
  const overdue = !!o.nextStepDate && o.nextStepDate < today();
  const quote = o.quotes[0];
  return (
    <article className="rounded-lg border bg-card p-3 shadow-xs">
      <button type="button" onClick={onOpen} className="block w-full text-left">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold leading-tight">{o.prospectName}</h3>
          <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
            {o.projectNumber}
          </span>
        </div>
        <p className="mt-1 text-sm tabular-nums">
          {dealValue(o)}
          <ValueTag o={o} />
        </p>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <User className="size-3" /> {o.ownerName ?? "No owner"}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3" /> {o.hours} h
          </span>
          <span>{daysSince(o.stageChangedAt)}d in stage</span>
          {o.probabilityOverride != null && (
            <span className="text-amber-600">
              {Math.round(o.probability * 100)}% (set by hand)
            </span>
          )}
        </div>
        {o.nextStep ? (
          <p className="mt-2 line-clamp-3 text-xs text-muted-foreground">
            Next: {o.nextStep}
            {o.nextStepDate && (
              <span className={cn(overdue && "font-semibold text-red-500")}>
                {" · "}
                {overdue ? "overdue " : ""}
                {shortDate(o.nextStepDate)}
              </span>
            )}
          </p>
        ) : (
          <p className="mt-2 text-xs font-semibold text-amber-600">
            No next step
          </p>
        )}
      </button>
      {o.stage === "contract_sent" && (
        <p
          className={cn(
            "mt-1.5 text-[11px] font-semibold",
            o.checklist.every((i) => i.done) ? "text-emerald-600" : "text-amber-600",
          )}
          title={o.checklist.filter((i) => !i.done).map((i) => i.label).join(", ") || "Ready for Won"}
        >
          Close checklist {o.checklist.filter((i) => i.done).length}/{o.checklist.length}
        </p>
      )}
      {o.lastActivity && (
        <p
          className="mt-1.5 truncate text-[11px] text-muted-foreground"
          title={o.lastActivity.summary}
        >
          Updated {whenLabel(o.lastActivity.at)}
          {o.lastActivity.by
            ? ` by ${o.lastActivity.by.split(" ")[0]}`
            : ""}: {o.lastActivity.summary}
        </p>
      )}
      {(() => {
        const w = waitingQuote(o);
        return w ? (
          <p className="mt-1.5 text-[11px] font-semibold text-orange-600" title="Sent long ago, not accepted or declined: follow up">
            Quote #{w.quote.quoteNumber} waiting {w.days} days
          </p>
        ) : null;
      })()}
      {missingQuote(o) && (
        <p className="mt-1.5 text-[11px] font-semibold text-amber-600" title="Link its Quotient quote, or move the deal back">
          No Quotient quote linked
        </p>
      )}
      {quote && (
        // Outside the card button: a link can't sit inside a button.
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-muted/40 px-2 py-1 text-[11px]">
          <span className="font-mono font-semibold">#{quote.quoteNumber}</span>
          <span
            className={cn(
              "rounded-full px-1.5 py-px font-semibold",
              quoteStatusTone(quote.status),
            )}
          >
            {quote.status}
          </span>
          {quote.views > 0 && (
            <span className="text-muted-foreground">{quote.views} views</span>
          )}
          {o.quotes.length > 1 && (
            <span className="text-muted-foreground">
              +{o.quotes.length - 1} more
            </span>
          )}
          {quote.url && (
            <a
              href={quote.url}
              target="_blank"
              rel="noreferrer"
              className="ml-auto inline-flex items-center gap-1 text-brand hover:underline"
            >
              Quotient <ExternalLink className="size-3" />
            </a>
          )}
        </div>
      )}
      <div className="mt-2 flex items-start gap-1 border-t pt-2">
        <span
          className="flex min-w-0 flex-1 flex-wrap items-center gap-1"
          title={
            o.services.length
              ? `Service lines: ${o.services.join(", ")}`
              : "No service line set"
          }
        >
          <Layers
            className="size-3 shrink-0 text-muted-foreground"
            aria-label="Service lines"
          />
          {o.services.length ? (
            o.services.map((x) => (
              <span
                key={x}
                className="whitespace-nowrap rounded-full border border-brand/40 bg-brand/10 px-1.5 text-[10px] leading-4 font-medium text-foreground"
              >
                {x}
              </span>
            ))
          ) : (
            <span className="text-[10px] text-amber-600">No service line</span>
          )}
        </span>
        <span className="flex shrink-0">
          <button
            type="button"
            aria-label="Previous stage"
            title="Move back a stage"
            disabled={!onBack || busy}
            onClick={onBack}
            className="rounded p-0.5 text-muted-foreground hover:bg-muted disabled:opacity-30"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Next stage"
            title="Move to the next stage"
            disabled={!onNext || busy}
            onClick={onNext}
            className="rounded p-0.5 text-muted-foreground hover:bg-muted disabled:opacity-30"
          >
            <ChevronRight className="size-4" />
          </button>
        </span>
      </div>
    </article>
  );
}
