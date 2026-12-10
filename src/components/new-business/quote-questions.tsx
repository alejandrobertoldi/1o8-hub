"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, MessageCircleQuestion } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { OpenQuestion } from "@/lib/new-business/quote-questions-server";
import { daysSince } from "./format";

const ago = (iso: string) => {
  const d = daysSince(iso);
  return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};

/**
 * Customer questions asked on a Quotient quote and not marked answered.
 * Answering happens in Quotient (it tells the hub nothing), so "Answered"
 * here closes it; an accepted or declined quote closes it too.
 */
export function QuoteQuestions({ onOpenDeal }: { onOpenDeal: (dealId: string) => void }) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["new-business-questions"],
    queryFn: async () => {
      const res = await fetch("/api/new-business/questions");
      if (!res.ok) throw new Error("Could not load questions");
      return (await res.json()) as { questions: OpenQuestion[] };
    },
    refetchInterval: 60_000,
  });
  const mark = useMutation({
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
  const qs = data?.questions ?? [];
  if (!qs.length) return null;

  return (
    <section className="rounded-xl border border-brand/60 bg-brand/10">
      <header className="flex items-center gap-2 px-4 py-2.5">
        <MessageCircleQuestion className="size-4 text-brand" />
        <h2 className="text-sm font-bold">
          {qs.length} customer question{qs.length === 1 ? "" : "s"} waiting for an answer
        </h2>
        <span className="text-xs text-muted-foreground">Answer in Quotient, then mark it answered here.</span>
      </header>
      <ul className="divide-y divide-brand/20 border-t border-brand/20">
        {qs.map((q) => (
          <li key={q.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <p>
                <span className="font-semibold">{q.company ?? q.dealName ?? "Prospect"}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {q.by ?? "customer"} on <span className="font-mono">#{q.quoteNumber}</span>
                  {q.quoteTitle ? ` ${q.quoteTitle}` : ""} · {ago(q.at)}
                  {q.ownerName ? ` · owner ${q.ownerName}` : q.dealId ? "" : " · not on a deal yet"}
                </span>
              </p>
              {q.text && <p className="mt-0.5 whitespace-pre-wrap text-foreground/90">&ldquo;{q.text}&rdquo;</p>}
            </div>
            <div className="flex items-center gap-1.5">
              {q.quoteUrl && (
                <a
                  href={q.quoteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1 rounded-md border bg-background px-2.5 text-xs font-medium hover:bg-muted"
                >
                  Answer in Quotient <ExternalLink className="size-3" />
                </a>
              )}
              {q.dealId && (
                <Button size="sm" variant="ghost" onClick={() => onOpenDeal(q.dealId!)}>
                  Open deal
                </Button>
              )}
              <Button size="sm" variant="outline" disabled={mark.isPending} onClick={() => mark.mutate(q.id)}>
                Answered
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
