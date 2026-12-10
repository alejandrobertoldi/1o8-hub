"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, ExternalLink, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { OpportunityView } from "@/lib/new-business";
import type { OpenQuestion } from "@/lib/new-business/quote-questions-server";
import { cn } from "@/lib/utils";
import type { Owner } from "./deal-dialog";
import { daysSince } from "./format";
import { missingQuote, QUOTE_WAIT_DAYS, waitingQuote } from "./missing-quotes";

type Kind = "question" | "missing" | "waiting";

const KINDS: Record<Kind, { label: string; chip: string }> = {
  question: { label: "Question", chip: "bg-brand/20 text-foreground" },
  missing: { label: "No quote", chip: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  waiting: { label: "Waiting", chip: "bg-orange-500/15 text-orange-700 dark:text-orange-400" },
};

type Row = {
  key: string;
  kind: Kind;
  deal: OpportunityView | null;
  name: string;
  detail: string;
  quote?: string | null;
  link?: string | null;
  action?: { label: string; run: () => void; disabled?: boolean };
  /** Who should act on it (the deal's owner). */
  ownerId: string | null;
  /** The line for this item in the email to the owner. */
  line: string;
};

const ago = (iso: string) => {
  const d = daysSince(iso);
  return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};

const SHOWN = 6;

const SECTIONS: Record<Kind, string> = {
  question: "Customer questions to answer in Quotient",
  missing: "Deals in Proposal / Contract sent with no Quotient quote linked",
  waiting: "Quotes still waiting for an answer",
};

/** One email to an owner listing everything of theirs that needs them, for us to send ourselves. */
export function ownerEmail(ownerName: string, rows: Pick<Row, "kind" | "line">[]) {
  const first = ownerName.split(" ")[0] || ownerName;
  const parts = [`Hi ${first},`, "", "A few things on the New Business board need you:"];
  for (const k of ["question", "missing", "waiting"] as Kind[]) {
    const items = rows.filter((r) => r.kind === k);
    if (!items.length) continue;
    parts.push("", `${SECTIONS[k]}:`, ...items.map((r) => `- ${r.line}`));
  }
  parts.push("", "Thanks!");
  return { subject: `New Business: ${rows.length} thing${rows.length === 1 ? "" : "s"} to check`, body: parts.join("\n") };
}

/** Copies the email and opens it in the mail app (the body too, when it fits in a mailto link). */
async function draft(to: string | null | undefined, e: { subject: string; body: string }) {
  await navigator.clipboard?.writeText(`${e.subject}\n\n${e.body}`).catch(() => {});
  const base = `mailto:${encodeURIComponent(to ?? "")}?subject=${encodeURIComponent(e.subject)}`;
  const withBody = `${base}&body=${encodeURIComponent(e.body)}`;
  const fits = withBody.length < 1900;
  window.location.href = fits ? withBody : base;
  toast.success(fits ? "Email drafted (also copied)" : "Email copied: paste it into the draft");
}

/**
 * Everything on New Business that needs someone, in one list: customer
 * questions on quotes, deals past Proposal sent with no Quotient quote, and
 * quotes waiting QUOTE_WAIT_DAYS+ days for an accept or decline.
 */
export function Attention({
  deals,
  allDeals,
  owners,
  onOpen,
}: {
  /** Deals shown (the owner filter applies). */
  deals: OpportunityView[];
  /** Every deal, to open the one a question is on. */
  allDeals: OpportunityView[];
  owners: Owner[];
  onOpen: (o: OpportunityView) => void;
}) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Kind | null>(null);
  const [expanded, setExpanded] = useState(false);
  const { data } = useQuery({
    queryKey: ["new-business-questions"],
    queryFn: async () => {
      const res = await fetch("/api/new-business/questions");
      if (!res.ok) throw new Error("Could not load questions");
      return (await res.json()) as { questions: OpenQuestion[] };
    },
    refetchInterval: 60_000,
  });
  const answered = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/new-business/questions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handled: true }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not save");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["new-business-questions"] }),
    onError: (e: Error) => toast.error(e.message),
  });
  const byId = new Map(allDeals.map((o) => [o.id, o]));
  const rows: Row[] = [];

  for (const q of data?.questions ?? []) {
    const deal = q.dealId ? (byId.get(q.dealId) ?? null) : null;
    rows.push({
      key: `q-${q.id}`,
      kind: "question",
      deal,
      name: q.company ?? q.dealName ?? "Prospect",
      detail: `${q.by ?? "Customer"} on #${q.quoteNumber} · ${ago(q.at)}${q.ownerName ? ` · owner ${q.ownerName}` : q.dealId ? "" : " · not on a deal yet"}`,
      quote: q.text,
      link: q.quoteUrl,
      action: { label: "Answered", run: () => answered.mutate(q.id), disabled: answered.isPending },
      ownerId: deal?.ownerId ?? null,
      line: `${q.company ?? q.dealName ?? "Prospect"}, quote #${q.quoteNumber}: ${q.by ?? "the customer"} asked ${ago(q.at)}: "${q.text ?? ""}"${q.quoteUrl ? `\n  ${q.quoteUrl}` : ""}`,
    });
  }
  for (const o of deals.filter(missingQuote)) {
    rows.push({
      key: `m-${o.id}`,
      kind: "missing",
      deal: o,
      name: o.prospectName,
      detail: `${o.stage === "contract_sent" ? "Contract sent" : "Proposal sent"} ${daysSince(o.stageChangedAt)} days, no Quotient quote linked · owner ${o.ownerName ?? "none"}`,
      ownerId: o.ownerId,
      line: `${o.prospectName}: in ${o.stage === "contract_sent" ? "Contract sent" : "Proposal sent"} for ${daysSince(o.stageChangedAt)} days with no Quotient quote linked. Which quote is it, or should it move back?`,
    });
  }
  const waiting = deals
    .map((o) => ({ o, w: waitingQuote(o) }))
    .flatMap((x) => (x.w ? [{ o: x.o, w: x.w }] : []))
    .sort((a, b) => b.w.days - a.w.days);
  for (const { o, w } of waiting) {
    const viewed = w.quote.lastEvent === "customer_viewed" && w.quote.lastEventAt ? w.quote.lastEventAt : null;
    const expired = !!w.quote.validUntil && w.quote.validUntil < new Date().toISOString().slice(0, 10);
    rows.push({
      key: `w-${o.id}`,
      kind: "waiting",
      deal: o,
      name: o.prospectName,
      detail: `#${w.quote.quoteNumber} sent ${w.days} days ago${viewed ? ` · viewed ${ago(viewed)}` : w.quote.views ? ` · ${w.quote.views} views` : " · no views"}${expired ? " · expired" : ""} · owner ${o.ownerName ?? "none"}`,
      link: w.quote.url,
      ownerId: o.ownerId,
      line: `${o.prospectName}, quote #${w.quote.quoteNumber}: sent ${w.days} days ago, not accepted or declined${viewed ? ` (last viewed ${ago(viewed)})` : ""}${expired ? ", expired" : ""}. Any news, or should it go to Lost / On hold?`,
    });
  }

  if (!rows.length) return null;
  const byOwner = owners
    .map((o) => ({ ...o, rows: rows.filter((r) => r.ownerId === o.id) }))
    .filter((o) => o.rows.length)
    .sort((a, b) => b.rows.length - a.rows.length);
  const counts = { question: 0, missing: 0, waiting: 0 } as Record<Kind, number>;
  for (const r of rows) counts[r.kind]++;
  const list = filter ? rows.filter((r) => r.kind === filter) : rows;
  const shown = expanded ? list : list.slice(0, SHOWN);

  return (
    <section className="rounded-xl border bg-card">
      <header className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <BellRing className="size-4 text-brand" />
        <h2 className="text-sm font-bold">
          {rows.length} thing{rows.length === 1 ? "" : "s"} need{rows.length === 1 ? "s" : ""} attention
        </h2>
        <div className="ml-auto flex flex-wrap gap-1">
          {([null, "question", "missing", "waiting"] as const).map((k) =>
            k && !counts[k] ? null : (
              <button
                key={k ?? "all"}
                type="button"
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs",
                  filter === k ? "border-foreground bg-foreground text-background" : "hover:bg-muted",
                )}
                title={k === "waiting" ? `Quotes sent ${QUOTE_WAIT_DAYS}+ days ago, not accepted or declined` : undefined}
                onClick={() => {
                  setFilter(k);
                  setExpanded(false);
                }}
              >
                {k ? `${KINDS[k].label} ${counts[k]}` : `All ${rows.length}`}
              </button>
            ),
          )}
        </div>
      </header>
      {byOwner.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b bg-muted/30 px-4 py-2 text-xs">
          <span className="text-muted-foreground">Email the owner a list of their items:</span>
          {byOwner.map((o) => (
            <Button key={o.id} size="sm" variant="outline" className="h-7" onClick={() => void draft(o.email, ownerEmail(o.name, o.rows))}>
              <Mail className="size-3.5" /> {o.name.split(" ")[0]} ({o.rows.length})
            </Button>
          ))}
        </div>
      )}
      <ul className="divide-y">
        {shown.map((r) => (
          <li key={r.key} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2 text-sm">
            <span className={cn("mt-0.5 w-20 shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-center text-[10px] font-bold uppercase", KINDS[r.kind].chip)}>
              {KINDS[r.kind].label}
            </span>
            <div className="min-w-0 flex-1">
              <p>
                {r.deal ? (
                  <button type="button" className="font-semibold hover:underline" onClick={() => onOpen(r.deal!)}>
                    {r.name}
                  </button>
                ) : (
                  <span className="font-semibold">{r.name}</span>
                )}
                <span className="text-xs text-muted-foreground"> · {r.detail}</span>
              </p>
              {r.quote && <p className="mt-0.5 whitespace-pre-wrap text-foreground/90">&ldquo;{r.quote}&rdquo;</p>}
            </div>
            <div className="flex items-center gap-1.5">
              {r.link && (
                <a
                  href={r.link}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1 rounded-md border bg-background px-2.5 text-xs font-medium hover:bg-muted"
                >
                  {r.kind === "question" ? "Answer in Quotient" : "Quote"} <ExternalLink className="size-3" />
                </a>
              )}
              {r.action && (
                <Button size="sm" variant="outline" disabled={r.action.disabled} onClick={r.action.run}>
                  {r.action.label}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {list.length > SHOWN && (
        <button type="button" className="w-full border-t px-4 py-2 text-xs font-medium text-muted-foreground hover:bg-muted/50" onClick={() => setExpanded((e) => !e)}>
          {expanded ? "Show fewer" : `Show all ${list.length}`}
        </button>
      )}
    </section>
  );
}
