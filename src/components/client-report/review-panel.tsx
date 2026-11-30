"use client";

import { useState } from "react";
import { Check, CornerUpLeft, History, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EVENT_LABEL, STATUS_LABEL, isReportStatus, type FlowActionOption } from "@/lib/client-report/flow";
import { cn } from "@/lib/utils";

export type FlowResponse = {
  status: string;
  statusLabel: string;
  steps: { key: string; label: string; role: string; people: { name: string; hasUser: boolean }[]; state: "done" | "current" | "upcoming" | "skipped" }[];
  waitingOn: { role: string; people: string[] } | null;
  canAct: boolean;
  canEdit: boolean;
  actions: FlowActionOption[];
  events: { id: string; action: string; from: string | null; to: string | null; note: string | null; actor: string | null; at: string }[];
};

const fmtWhen = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const statusName = (s: string | null) => (s && isReportStatus(s) ? STATUS_LABEL[s] : s ?? "");

/** PM → AM → ES review: where the report is, who it waits on, the buttons for this person, and the history. */
export function ReviewPanel({ flow, onAction, busy, notice }: { flow: FlowResponse; onAction: (a: FlowActionOption, note: string | null) => void; busy: boolean; notice?: string | null }) {
  const [noteFor, setNoteFor] = useState<FlowActionOption | null>(null);
  const [note, setNote] = useState("");
  const [showHistory, setShowHistory] = useState(false);

  const submit = (a: FlowActionOption, n: string | null) => {
    onAction(a, n);
    setNoteFor(null);
    setNote("");
  };

  return (
    <section className="mx-auto mb-5 max-w-[8.5in] rounded-xl border bg-card p-4" aria-label="Review">
      <ol className="flex flex-wrap items-stretch gap-2">
        {flow.steps.map((s, i) => (
          <li
            key={s.key}
            className={cn(
              "flex min-w-[8.5rem] flex-1 flex-col rounded-lg border px-3 py-2",
              s.state === "current" && "border-brand bg-brand/10",
              s.state === "done" && "border-transparent bg-muted",
              (s.state === "upcoming" || s.state === "skipped") && "opacity-60",
            )}
          >
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {s.state === "done" ? <Check className="size-3.5 text-emerald-600" /> : <span className="tabular-nums">{i + 1}</span>}
              {s.label}
            </span>
            <span className="mt-0.5 text-sm">
              {s.state === "skipped"
                ? "No one assigned, skipped"
                : s.people.length
                  ? s.people.map((p) => p.name + (p.hasUser ? "" : " (no hub user)")).join(", ")
                  : s.role}
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          {flow.status === "sent" ? (
            "Sent to the client."
          ) : flow.status === "approved" ? (
            <>Approved. {flow.waitingOn ? <>The {flow.waitingOn.role} ({flow.waitingOn.people.join(", ")}) sends it to the client.</> : "Ready to send."}</>
          ) : flow.waitingOn ? (
            <>
              Waiting on <strong>{flow.waitingOn.people.join(", ")}</strong> ({flow.waitingOn.role}).
            </>
          ) : (
            "No one on the client's team can review this step. Assign a PM, AM or ES on the client profile."
          )}
          {!flow.canAct && flow.status !== "sent" && <span className="text-muted-foreground"> You can read it; only the person at this step edits and approves.</span>}
        </p>
        {flow.actions.length > 0 && !noteFor && (
          <div className="flex flex-wrap gap-2">
            {flow.actions.map((a) => (
              <Button
                key={a.action}
                size="sm"
                variant={a.action === "approve" ? "default" : "outline"}
                disabled={busy}
                onClick={() => (a.needsNote ? setNoteFor(a) : confirm(`${a.label}?`) && submit(a, null))}
              >
                {busy && a.action === "approve" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : a.action === "approve" ? (
                  <Check className="size-4" />
                ) : a.action === "reopen" ? (
                  <RotateCcw className="size-4" />
                ) : (
                  <CornerUpLeft className="size-4" />
                )}
                {a.label}
              </Button>
            ))}
          </div>
        )}
      </div>

      {noteFor && (
        <div className="mt-3 space-y-2">
          <textarea
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="What needs to change? They get this note by email."
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setNoteFor(null)}>
              Cancel
            </Button>
            <Button size="sm" disabled={!note.trim() || busy} onClick={() => submit(noteFor, note.trim())}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              {noteFor.label}
            </Button>
          </div>
        </div>
      )}

      {notice && <p className="mt-2 text-xs text-muted-foreground">{notice}</p>}

      {flow.events.length > 0 && (
        <div className="mt-3 border-t pt-2">
          <button type="button" onClick={() => setShowHistory((v) => !v)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" aria-expanded={showHistory}>
            <History className="size-3.5" /> {showHistory ? "Hide history" : `History (${flow.events.length})`}
          </button>
          {showHistory && (
            <ul className="mt-2 space-y-2">
              {[...flow.events].reverse().map((e) => (
                <li key={e.id} className="text-sm">
                  <span className="text-muted-foreground">{fmtWhen(e.at)} · </span>
                  <span className="font-medium">{e.actor ?? "Someone"}</span> {(EVENT_LABEL[e.action] ?? e.action).toLowerCase()}
                  {e.to && e.action !== "generated" && <span className="text-muted-foreground"> → {statusName(e.to)}</span>}
                  {e.note && <p className="mt-0.5 whitespace-pre-wrap rounded bg-muted px-2 py-1 text-[13px]">{e.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
