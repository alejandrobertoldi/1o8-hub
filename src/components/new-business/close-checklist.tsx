"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Circle, ClipboardCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { ChecklistItem, ManualChecklistKey } from "@/lib/new-business";
import { cn } from "@/lib/utils";

/**
 * Contract sent → Won: the contract (or "not needed" when the accepted quote
 * is the agreement), the client in the hub, and its first onboarding steps.
 * Won stays locked until every item is done.
 */
export function CloseChecklistPanel({
  dealId,
  clientIdCode,
  items,
  onChange,
}: {
  dealId: string;
  clientIdCode: string | null;
  items: ChecklistItem[];
  onChange: (items: ChecklistItem[]) => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const done = items.filter((i) => i.done).length;
  const notNeeded = items.find((i) => i.key === "contractSent")?.hint?.startsWith("Not needed") ?? false;

  const tick = async (key: ManualChecklistKey, value: boolean) => {
    setBusy(key);
    try {
      const res = await fetch(`/api/new-business/${dealId}/checklist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, done: value }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not save");
      onChange(json.checklist);
      qc.invalidateQueries({ queryKey: ["new-business"] });
      qc.invalidateQueries({ queryKey: ["new-business-activity", dealId] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-lg border border-brand/40 bg-brand/5 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <ClipboardCheck className="size-4 text-brand" />
        <p className="text-sm font-bold">Close checklist</p>
        <span className="text-xs text-muted-foreground">
          {done}/{items.length} done · all of it before Won
        </span>
        {clientIdCode && (
          <Link
            href={`/clients/${encodeURIComponent(clientIdCode)}/onboarding`}
            className="ml-auto text-xs text-brand hover:underline"
          >
            Open {clientIdCode} onboarding
          </Link>
        )}
      </div>
      <ul className="grid gap-1 sm:grid-cols-2">
        {items.map((i) => {
          const manual = i.manual && !notNeeded;
          return (
            <li key={i.key} className="flex items-start gap-2 text-sm">
              {manual ? (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => tick(i.key as ManualChecklistKey, !i.done)}
                  aria-label={`${i.done ? "Untick" : "Tick"} ${i.label}`}
                  className={cn(
                    "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border",
                    i.done ? "border-emerald-600 bg-emerald-600 text-white" : "border-field-border bg-field-bg",
                  )}
                >
                  {busy === i.key ? <Loader2 className="size-3 animate-spin" /> : i.done && <Check className="size-3" />}
                </button>
              ) : i.done ? (
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />
              ) : (
                <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              )}
              <span className={cn(!i.done && "text-muted-foreground")}>
                {i.label}
                {i.hint && <span className="block text-[11px] text-muted-foreground">{i.hint}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <label className="mt-2 flex items-center gap-2 border-t pt-2 text-xs text-muted-foreground">
        <input
          type="checkbox"
          checked={notNeeded}
          disabled={busy !== null}
          onChange={(e) => tick("contractNotNeeded", e.target.checked)}
        />
        No separate contract: the accepted quote is the signed agreement
      </label>
    </div>
  );
}
