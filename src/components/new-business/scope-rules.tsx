"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FileUp, Sparkles, SplitSquareHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SERVICES } from "@/lib/new-business";
import { SPLIT_TOLERANCE, splitsTotal, type Splits } from "@/lib/new-business/quote-scope";
import { cn } from "@/lib/utils";
import { money } from "./format";

type Rule = { key: string; label: string; quotes: number; amount: number; splits: Splits | null; source: "ai" | "manual" | null };

const splitText = (s: Splits | null) =>
  s ? Object.entries(s).map(([k, v]) => `${k} ${Math.round(v)}%`).join(" · ") : "No split yet";

/**
 * Fee concepts Claude reads from quotes ("media + retail management",
 * "email + sms"…) and how each splits across service lines. Deals take their
 * fees per line from their quote's concepts, so a change here updates every
 * deal that quotes the concept.
 */
export function ScopeRules() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const { data, isLoading } = useQuery({
    queryKey: ["new-business-scope-rules"],
    queryFn: async () => {
      const res = await fetch("/api/new-business/scope-rules");
      if (!res.ok) throw new Error("Could not load the concept splits");
      return (await res.json()) as { rules: Rule[] };
    },
  });
  const save = useMutation({
    mutationFn: async (v: { label: string; splits: Record<string, number> | null }) => {
      const res = await fetch("/api/new-business/scope-rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(v),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Save failed");
      return json as { dealsUpdated: number };
    },
    onSuccess: (r) => {
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["new-business-scope-rules"] });
      qc.invalidateQueries({ queryKey: ["new-business"] });
      toast.success(`Saved · ${r.dealsUpdated} deal${r.dealsUpdated === 1 ? "" : "s"} recalculated`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<string | null>(null);
  /** Reads several Quotient quote PDFs one after the other; each finds its quote by the number printed on it. */
  const readPdfs = async (files: File[]) => {
    let ok = 0;
    const failed: string[] = [];
    for (const [i, f] of files.entries()) {
      setReading(`Reading ${i + 1} of ${files.length}: ${f.name}`);
      const body = new FormData();
      body.append("file", f);
      const res = await fetch("/api/new-business/scope-pdf", { method: "POST", body }).catch(() => null);
      const json = res ? await res.json().catch(() => ({})) : {};
      if (res?.ok) ok++;
      else failed.push(`${f.name}: ${json.error ?? "failed"}`);
    }
    setReading(null);
    qc.invalidateQueries({ queryKey: ["new-business-scope-rules"] });
    qc.invalidateQueries({ queryKey: ["new-business"] });
    if (ok) toast.success(`Read ${ok} quote${ok === 1 ? "" : "s"}`);
    for (const f of failed) toast.error(f, { duration: 10000 });
  };

  const rules = data?.rules ?? [];
  const toCheck = rules.filter((r) => r.source !== "manual").length;
  const open = (r: Rule) => {
    setEditing(r.key);
    setDraft(Object.fromEntries(Object.entries(r.splits ?? {}).map(([k, v]) => [k, String(Math.round(v * 100) / 100)])));
  };

  return (
    <section className="rounded-xl border bg-card">
      <header className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <SplitSquareHorizontal className="size-4 text-brand" />
        <h2 className="text-sm font-bold">Quote concepts by service line</h2>
        <span className="text-xs text-muted-foreground">
          Claude reads each quote&apos;s fees by concept; each concept splits across service lines here.
        </span>
        {toCheck > 0 && <span className="text-xs font-semibold text-amber-600">{toCheck} to confirm</span>}
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) void readPdfs(files);
          }}
        />
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={!!reading}
          title="Download the quotes as PDF from Quotient and pick them all here; each one finds its quote by its number"
          onClick={() => fileRef.current?.click()}
        >
          <FileUp className="size-3.5" /> {reading ?? "Read quote PDFs"}
        </Button>
      </header>
      {isLoading ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">Loading…</p>
      ) : !rules.length ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">
          No quotes read yet. New quotes are read when Quotient&apos;s webhook brings them; for an existing deal, open it and
          use &ldquo;Read scope&rdquo; on its quote (paste the quote page or upload its PDF).
        </p>
      ) : (
        <ul className="divide-y">
          {rules.map((r) => (
            <li key={r.key} className="px-4 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="min-w-0 flex-1 font-medium">{r.label}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {r.quotes} quote{r.quotes === 1 ? "" : "s"} · {money(r.amount)}
                </span>
                <span
                  className={cn(
                    "text-xs",
                    !r.splits ? "font-semibold text-red-500" : r.source === "ai" ? "text-amber-600" : "text-muted-foreground",
                  )}
                >
                  {r.source === "ai" && <Sparkles className="mr-1 inline size-3" />}
                  {splitText(r.splits)}
                </span>
                {r.source === "ai" && r.splits && (
                  <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate({ label: r.label, splits: r.splits })}>
                    Confirm
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => (editing === r.key ? setEditing(null) : open(r))}>
                  {editing === r.key ? "Close" : "Edit split"}
                </Button>
              </div>
              {editing === r.key && (
                <SplitEditor
                  label={r.label}
                  draft={draft}
                  setDraft={setDraft}
                  saving={save.isPending}
                  onCancel={() => setEditing(null)}
                  onSave={(splits) => save.mutate({ label: r.label, splits })}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Edits one concept's split: a share per service line that must add up to
 * exactly 100% before it saves. Clicking a line's name gives it all 100%.
 */
function SplitEditor({
  label,
  draft,
  setDraft,
  saving,
  onCancel,
  onSave,
}: {
  label: string;
  draft: Record<string, string>;
  setDraft: (fn: (d: Record<string, string>) => Record<string, string>) => void;
  saving: boolean;
  onCancel: () => void;
  onSave: (splits: Record<string, number>) => void;
}) {
  const total = Math.round(splitsTotal(draft) * 100) / 100;
  const ok = Math.abs(total - 100) <= SPLIT_TOLERANCE;
  const parts = SERVICES.map((s) => [s, Number(draft[s]) || 0] as const).filter(([, v]) => v > 0);
  return (
    <div className="mt-2 rounded-lg border bg-muted/30 p-3">
      <p className="mb-2 text-xs text-muted-foreground">
        How <span className="font-medium text-foreground">{label}</span> splits across service lines. The shares must add up to
        100%. Click a line&apos;s name to put all 100% on it.
      </p>
      <div className="mb-3 flex h-6 overflow-hidden rounded-md border bg-background text-[11px] font-medium">
        {parts.length ? (
          parts.map(([s, v], i) => (
            <div
              key={s}
              title={`${s} ${v}%`}
              className={cn("flex items-center justify-center truncate px-1", i % 2 ? "bg-brand/50" : "bg-brand text-brand-foreground")}
              style={{ width: `${(v / Math.max(total, 100)) * 100}%` }}
            >
              {s} {v}%
            </div>
          ))
        ) : (
          <span className="flex items-center px-2 text-muted-foreground">No shares yet</span>
        )}
      </div>
      <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {SERVICES.map((s) => {
          const has = (Number(draft[s]) || 0) > 0;
          return (
            <div key={s} className={cn("flex items-center gap-2 rounded-md px-2 py-1", has && "bg-brand/10")}>
              <button
                type="button"
                className={cn("flex-1 text-left text-sm hover:underline", has ? "font-medium" : "text-muted-foreground")}
                title={`Put all 100% on ${s}`}
                onClick={() => setDraft(() => ({ [s]: "100" }))}
              >
                {s}
              </button>
              <input
                type="number"
                min={0}
                max={100}
                inputMode="decimal"
                aria-label={`${s} share of ${label}`}
                placeholder="0"
                className="h-8 w-20 rounded-md border bg-background px-2 text-right text-sm tabular-nums"
                value={draft[s] ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, [s]: e.target.value }))}
              />
              <span className="text-xs text-muted-foreground">%</span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
        <span className={cn("text-sm font-semibold tabular-nums", ok ? "text-emerald-600" : "text-red-500")}>
          {ok ? <Check className="mr-1 inline size-4" /> : null}
          Total {total}%
        </span>
        {!ok && (
          <span className="text-xs text-red-500">
            {total > 100 ? `${Math.round((total - 100) * 100) / 100}% too much` : `${Math.round((100 - total) * 100) / 100}% left to assign`}
          </span>
        )}
        <Button size="sm" variant="ghost" className="ml-auto" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={saving || !ok}
          title={ok ? undefined : "The shares must add up to 100%"}
          onClick={() =>
            onSave(Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, Number(v) || 0]).filter(([, v]) => (v as number) > 0)))
          }
        >
          Save split
        </Button>
      </div>
    </div>
  );
}
