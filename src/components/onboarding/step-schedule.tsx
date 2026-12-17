"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, ExternalLink, Loader2, Send, SkipForward, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { dueState, STEP_DUE_DAY } from "@/lib/onboarding/schedule";
import { money, type SignedQuoteSummary } from "@/lib/onboarding/new-client-signed";

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const pretty = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function usePostStep(clientIdCode: string, stepKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const res = await fetch(`/api/clients/${encodeURIComponent(clientIdCode)}/onboarding/${stepKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed (${res.status})`);
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["onboarding", clientIdCode] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

const TONE: Record<string, string> = {
  done: "border-border text-muted-foreground",
  later: "border-border text-muted-foreground",
  soon: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  today: "border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold",
  late: "border-red-500/50 bg-red-500/10 text-red-600 dark:text-red-400 font-semibold",
};

/** Due date chip (editable), Skip with a reason, and the skipped note. Shown on every step card. */
export function StepSchedule({
  clientIdCode,
  step,
}: {
  clientIdCode: string;
  step: { key: string; status: string; dueDate?: string | null; metadata: Record<string, unknown> | null };
}) {
  const post = usePostStep(clientIdCode, step.key);
  const [editingDue, setEditingDue] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [reason, setReason] = useState("");
  const meta = step.metadata ?? {};
  const skipped = step.status === "skipped";
  const done = step.status === "completed" || skipped;
  const state = dueState(step.dueDate ?? null, todayIso(), done);
  const customDue = typeof meta.dueDate === "string";

  return (
    <div className="mt-1.5 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {editingDue ? (
          <span className="inline-flex items-center gap-1.5">
            <DatePicker
              value={step.dueDate ?? ""}
              onChange={(v) => {
                post.mutate({ dueDate: v || null });
                setEditingDue(false);
              }}
              className="h-7 text-xs"
            />
            {customDue && STEP_DUE_DAY[step.key] !== undefined && (
              <button type="button" className="text-[11px] text-muted-foreground hover:underline" onClick={() => { post.mutate({ dueDate: null }); setEditingDue(false); }}>
                Reset to SOP
              </button>
            )}
            <button type="button" aria-label="Cancel" className="text-muted-foreground hover:text-foreground" onClick={() => setEditingDue(false)}>
              <X className="size-3.5" />
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setEditingDue(true)}
            title={customDue ? "Due date set by hand — click to change" : "Due date from the SOP timing (days after signing) — click to change"}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] hover:border-brand/60 ${state ? TONE[state.tone] : "border-dashed border-border text-muted-foreground"}`}
          >
            <CalendarClock className="size-3" />
            {state ? state.label : "Set due date"}
            {customDue && <span className="opacity-60">· custom</span>}
          </button>
        )}
        {!done && !skipping && (
          <button
            type="button"
            onClick={() => setSkipping(true)}
            className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground hover:border-foreground/40"
          >
            <SkipForward className="size-3" /> Skip
          </button>
        )}
      </div>

      {skipping && (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            post.mutate({ skip: true, reason }, { onSuccess: () => { setSkipping(false); setReason(""); } });
          }}
        >
          <input
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why is this step skipped? (required)"
            className="h-8 flex-1 rounded-md border bg-background px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-[var(--brand)]"
          />
          <Button type="submit" size="sm" className="h-8" disabled={reason.trim().length < 3 || post.isPending}>
            {post.isPending ? <Loader2 className="size-3.5 animate-spin" /> : "Skip step"}
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => setSkipping(false)}>
            Cancel
          </Button>
        </form>
      )}

      {skipped && (
        <div className="flex items-start justify-between gap-3 rounded-md border border-dashed border-border bg-muted/40 px-3 py-2 text-xs">
          <div>
            <span className="font-semibold">Skipped:</span> {String(meta.skipReason ?? "—")}
            <div className="text-[10px] text-muted-foreground">
              {meta.skippedBy ? `by ${String(meta.skippedBy)}` : ""}
              {typeof meta.skippedAt === "string" ? ` · ${new Date(meta.skippedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}
            </div>
          </div>
          <button type="button" onClick={() => post.mutate({ unskip: true })} className="inline-flex shrink-0 items-center gap-1 text-[11px] text-brand hover:underline">
            <Undo2 className="size-3" /> Undo skip
          </button>
        </div>
      )}
    </div>
  );
}

/** "Signed on …" — Day 0 of the SOP; every due date counts from it. */
export function SignedOnBar({ clientIdCode, signedOn, source }: { clientIdCode: string; signedOn: string | null; source: string | null }) {
  const post = usePostStep(clientIdCode, "create_client");
  const [editing, setEditing] = useState(false);
  const from: Record<string, string> = {
    manual: "set by hand",
    quote: "accepted quote in Quotient",
    deal: "deal marked Won",
    onboarding_date: "client's onboarding date",
    created: "day the client was created in the hub",
  };
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-card/50 px-4 py-2.5 text-xs">
      <CalendarClock className="size-4 text-brand" />
      <span className="font-semibold">Quote signed</span>
      {editing ? (
        <>
          <DatePicker
            value={signedOn ?? ""}
            onChange={(v) => {
              post.mutate({ signedOn: v || null });
              setEditing(false);
            }}
            className="h-7 text-xs"
          />
          {source === "manual" && (
            <button type="button" className="text-muted-foreground hover:underline" onClick={() => { post.mutate({ signedOn: null }); setEditing(false); }}>
              Use quote / deal date
            </button>
          )}
          <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </>
      ) : (
        <>
          <span>{signedOn ? pretty(signedOn) : "unknown"}</span>
          {signedOn && source && <span className="text-muted-foreground">({from[source] ?? source})</span>}
          <button type="button" className="text-brand hover:underline" onClick={() => setEditing(true)}>
            {signedOn ? "Change" : "Set the signing date"}
          </button>
        </>
      )}
      <span className="ml-auto text-muted-foreground">Due dates follow the SOP: Phase 1 on Day 0, Phase 2 by Day 1.</span>
    </div>
  );
}

interface NewClientSignedPreview {
  quote: SignedQuoteSummary;
  subject: string;
  html: string;
  recipients: string[];
}

function useSignedQuote(clientIdCode: string) {
  return useQuery<NewClientSignedPreview>({
    queryKey: ["new-client-signed", clientIdCode],
    queryFn: async () => {
      const res = await fetch(`/api/clients/${encodeURIComponent(clientIdCode)}/onboarding/new_client_signed`);
      if (!res.ok) throw new Error("Failed to load the signed quote");
      return res.json();
    },
    staleTime: 60_000,
  });
}

/** Verify Quote Details: what the hub knows about the signed quote, next to the SOP checks. */
export function SignedQuoteSummaryCard({ clientIdCode }: { clientIdCode: string }) {
  const { data, isLoading, error } = useSignedQuote(clientIdCode);
  if (isLoading) return <Loader2 className="mt-2 size-4 animate-spin text-muted-foreground" />;
  if (error || !data) return <p className="mt-2 text-xs text-red-500">{(error as Error)?.message ?? "No data"}</p>;
  const q = data.quote;
  const found = q.quoteNumber || q.services.length || q.monthly != null;
  return (
    <div className="mt-3 space-y-3 rounded-lg border border-border/60 bg-background/40 p-3 text-xs">
      {!found ? (
        <p className="text-amber-600">
          No won deal or Quotient quote is linked to {q.clientName}. Link the quote in New Business (won deal → &ldquo;Set up client&rdquo;), or verify it in Quotient directly.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {q.quoteUrl ? (
              <a href={q.quoteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand hover:underline">
                Quote {q.quoteNumber} <ExternalLink className="size-3" />
              </a>
            ) : q.quoteNumber ? (
              <span className="font-semibold">Quote {q.quoteNumber}</span>
            ) : null}
            {q.quoteStatus && <span className="text-muted-foreground">{q.quoteStatus}</span>}
            {q.signedOn && <span className="text-muted-foreground">signed {pretty(q.signedOn)}</span>}
          </div>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted-foreground">Primary contact</dt>
            <dd>{[q.contactName, q.contactEmail].filter(Boolean).join(" · ") || "—"}</dd>
            <dt className="text-muted-foreground">Services</dt>
            <dd>{q.services.join(", ") || "—"}</dd>
            <dt className="text-muted-foreground">MRR / one-time</dt>
            <dd>
              <strong>{money(q.monthly)}</strong>/mo · {money(q.oneTime)} one-time
            </dd>
            <dt className="text-muted-foreground">Contract length</dt>
            <dd>{q.termMonths ? `${q.termMonths} months` : "—"}</dd>
          </dl>
          {q.lines.length > 0 && (
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Line items</p>
              <ul className="space-y-0.5">
                {q.lines.map((l, i) => (
                  <li key={`${l.title}-${i}`} className="flex justify-between gap-3">
                    <span>{l.title}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {[l.monthly ? `${money(l.monthly)}/mo` : "", l.oneTime ? `${money(l.oneTime)}` : ""].filter(Boolean).join(" + ")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {q.notes.length > 0 && (
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Notes / custom terms</p>
              {q.notes.map((n, i) => (
                <p key={i} className="whitespace-pre-line">{n}</p>
              ))}
            </div>
          )}
        </>
      )}
      <div className="border-t border-border/60 pt-2 text-muted-foreground">
        <span className="font-semibold text-foreground">Flag right away if:</span> optional items were selected that change scope · pricing deviates from standard packages · custom deliverables were promised in the notes.
      </div>
    </div>
  );
}

/** "New Client Signed": recipients, preview and send (SOP 1.2). */
export function NewClientSignedPanel({ clientIdCode, sentTo }: { clientIdCode: string; sentTo?: string | null }) {
  const qc = useQueryClient();
  const { data, isLoading } = useSignedQuote(clientIdCode);
  const [recipients, setRecipients] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const value = recipients ?? (data?.recipients ?? []).join(", ");
  const send = useMutation({
    mutationFn: async () => {
      const emails = value.split(/[,;\s]+/).map((e) => e.trim()).filter(Boolean);
      const res = await fetch(`/api/clients/${encodeURIComponent(clientIdCode)}/onboarding/new_client_signed`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emails }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || `Failed (${res.status})`);
      return out as { sentTo: string };
    },
    onSuccess: (out) => {
      toast.success(`Sent to ${out.sentTo}`);
      qc.invalidateQueries({ queryKey: ["onboarding", clientIdCode] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading || !data) return <Loader2 className="mt-2 size-4 animate-spin text-muted-foreground" />;
  return (
    <div className="mt-3 space-y-2">
      {sentTo && <p className="text-xs text-muted-foreground">Last sent to {sentTo}</p>}
      <label className="block space-y-1">
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          Recipients (Operations, C-Suite, AMs/PMs, department heads, Finance)
        </span>
        <textarea
          value={value}
          onChange={(e) => setRecipients(e.target.value)}
          rows={2}
          className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-[var(--brand)]"
        />
      </label>
      <button type="button" onClick={() => setPreview((p) => !p)} className="text-xs text-[var(--brand)] hover:underline">
        {preview ? "Hide email preview ↑" : "Preview email ↓"}
      </button>
      {preview && (
        <div className="overflow-hidden rounded-lg border">
          <p className="border-b bg-muted/40 px-3 py-1.5 text-xs">
            <span className="text-muted-foreground">Subject:</span> {data.subject}
          </p>
          <iframe srcDoc={data.html} className="h-[28rem] w-full" sandbox="allow-same-origin" title="New Client Signed preview" />
        </div>
      )}
      <div className="flex justify-end">
        <Button size="sm" className="h-8 gap-1.5" disabled={send.isPending || !value.trim()} onClick={() => send.mutate()}>
          {send.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
          {sentTo ? "Re-send" : "Send to the team"}
        </Button>
      </div>
    </div>
  );
}
