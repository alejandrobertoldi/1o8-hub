"use client";

import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileUp, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { QuoteSummary } from "@/lib/new-business";
import { money } from "./format";

/**
 * Under a linked quote: what Claude read from it (fees by concept), and how
 * to have it read — from Quotient's webhook items, a pasted quote page or the
 * quote PDF.
 */
export function QuoteScopeReader({ quote }: { quote: QuoteSummary }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const read = useMutation({
    mutationFn: async (body: { text: string } | { fromWebhook: true } | File) => {
      let init: RequestInit;
      if (body instanceof File) {
        const form = new FormData();
        form.append("file", body);
        init = { method: "POST", body: form };
      } else init = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
      const res = await fetch(`/api/new-business/quotes/${quote.id}/scope`, init);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Claude couldn't read the quote");
      return json as { cached: boolean };
    },
    onSuccess: (r) => {
      setOpen(false);
      setText("");
      qc.invalidateQueries({ queryKey: ["new-business"] });
      qc.invalidateQueries({ queryKey: ["new-business-scope-rules"] });
      toast.success(r.cached ? "Already read: nothing changed" : "Scope read · deal fees per service line updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const s = quote.scope;
  const sum = s?.concepts.reduce((a, c) => a + c.amount, 0) ?? 0;
  const off = s?.quoteTotal != null && Math.abs(sum - s.quoteTotal) > Math.max(5, s.quoteTotal * 0.001);
  // Same concept across periods, added up.
  const byConcept = new Map<string, { amount: number; oneTime: boolean }>();
  for (const c of s?.concepts ?? []) {
    const v = byConcept.get(c.concept) ?? { amount: 0, oneTime: c.billing === "one_time" };
    byConcept.set(c.concept, { amount: v.amount + c.amount, oneTime: v.oneTime && c.billing === "one_time" });
  }

  return (
    <div className="ml-6 mt-1 text-xs">
      {s ? (
        <div className="space-y-1">
          <p className="text-muted-foreground">
            <Sparkles className="mr-1 inline size-3 text-brand" />
            Read by Claude ({s.source}){s.termMonths ? ` · ${s.termMonths}-month term` : ""}: agency fees {money(sum)}
            {s.quoteTotal != null && (off ? <span className="font-semibold text-amber-600"> · quote says {money(s.quoteTotal)}, check it</span> : " ✓")}
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {[...byConcept].map(([c, v]) => (
              <li key={c} className="rounded-full bg-muted px-2 py-0.5">
                {c} <span className="tabular-nums text-muted-foreground">{money(v.amount)}{v.oneTime ? " once" : ""}</span>
              </li>
            ))}
          </ul>
          {s.excluded.length > 0 && (
            <p className="text-muted-foreground">
              Left out: {s.excluded.map((e) => `${e.label}${e.amount != null ? ` (${money(e.amount)})` : ""}`).join(" · ")}
            </p>
          )}
          {s.notes && <p className="text-muted-foreground">{s.notes}</p>}
        </div>
      ) : (
        <p className="text-muted-foreground">Fees per service line: not read yet.</p>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {quote.hasWebhookItems && (
          <Button size="sm" variant="outline" className="h-7 text-xs" disabled={read.isPending} onClick={() => read.mutate({ fromWebhook: true })}>
            <Sparkles className="size-3" /> Read from Quotient
          </Button>
        )}
        <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={read.isPending} onClick={() => setOpen((v) => !v)}>
          {s ? "Read again (paste)" : "Read scope (paste the quote)"}
        </Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={read.isPending} onClick={() => file.current?.click()}>
          <FileUp className="size-3" /> Upload PDF
        </Button>
        <input
          ref={file}
          type="file"
          accept="application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) read.mutate(f);
            e.target.value = "";
          }}
        />
        {read.isPending && <span className="text-muted-foreground">Claude is reading the quote… (up to a minute)</span>}
      </div>
      {open && (
        <div className="mt-2 space-y-2">
          <textarea
            aria-label={`Text of quote ${quote.quoteNumber}`}
            className="h-40 w-full rounded-md border bg-background p-2 text-xs"
            placeholder="Open the quote in Quotient, select all (⌘A), copy and paste it here."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button size="sm" disabled={read.isPending || text.trim().length < 40} onClick={() => read.mutate({ text })}>
            <Sparkles className="size-3" /> Read with Claude
          </Button>
        </div>
      )}
    </div>
  );
}
