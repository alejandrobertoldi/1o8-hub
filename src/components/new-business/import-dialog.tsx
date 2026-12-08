"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { money } from "./format";

type Kind = "prospects" | "quotes";
type ProspectRow = {
  rowNumber: number;
  company: string;
  unit: string;
  action: "create" | "update" | "skip";
  sheetStage: string;
  stage: string | null;
  monthlyFee: number | null;
  oneTimeFee: number | null;
  valueSource: string | null;
  quoteNumbers: string[];
  reason: string | null;
  warnings: string[];
};
type QuoteRow = {
  quoteNumber: string;
  title: string | null;
  forName: string | null;
  total: number | null;
  status: string | null;
  action: "create" | "update";
  dealName: string | null;
  matchedBy: string | null;
};
type Result = {
  created: number;
  updated: number;
  skipped?: number;
  linked?: number;
  applied: boolean;
  rows: (ProspectRow | QuoteRow)[];
};

const COPY: Record<Kind, { title: string; how: string }> = {
  prospects: {
    title: "Aalap's tracker (Prospects tab)",
    how: "In the New Business Prospect Tracker, open the Prospects tab, then File → Download → Comma-separated values (.csv). Only 1O8 rows are imported; running it again updates the same deals.",
  },
  quotes: {
    title: "Quotient quotes",
    how: "In Quotient: Account Settings → Import / Export Data. First \"Summary of Quotes\" (the quotes, linked to deals by quote number, email, domain or company), then \"Quotes with Price Items\" (each quote's line items, so every deal gets its value per service line). Quotient makes one file per year; import each.",
  },
};

/** Two-step import (check, then import) of the sheet's Prospects tab or Quotient's quote export. */
export function ImportDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<Kind>("prospects");
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const run = useMutation({
    mutationFn: async (apply: boolean) => {
      const res = await fetch("/api/new-business/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, csv: file?.csv, apply }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not read the file");
      return json as Result;
    },
    onSuccess: (r) => {
      setResult(r);
      if (r.applied) {
        toast.success(`Imported: ${r.created} new, ${r.updated} updated`);
        onDone();
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reset = (k: Kind = kind) => {
    setKind(k);
    setFile(null);
    setResult(null);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          reset();
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Import</DialogTitle>
          <DialogDescription>
            Check the file first: nothing is saved until you press Import.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-1">
          {(Object.keys(COPY) as Kind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => reset(k)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-semibold",
                kind === k
                  ? "bg-brand text-brand-foreground"
                  : "text-muted-foreground hover:bg-muted",
              )}
            >
              {COPY[k].title}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">{COPY[kind].how}</p>
        <input
          type="file"
          accept=".csv,text/csv"
          className="text-sm"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            setResult(null);
            setFile(f ? { name: f.name, csv: await f.text() } : null);
          }}
        />
        {result && (
          <div className="space-y-2">
            <p className="text-sm font-medium">
              {result.applied ? "Imported" : "Ready to import"}:{" "}
              {result.created} new · {result.updated} updated
              {result.skipped != null && ` · ${result.skipped} skipped`}
              {result.linked != null && ` · ${result.linked} linked to a deal`}
            </p>
            <div className="max-h-[45vh] overflow-auto rounded-lg border">
              <table className="w-full text-left text-xs">
                <tbody className="divide-y">
                  {kind === "prospects"
                    ? (result.rows as ProspectRow[]).map((r) => (
                        <tr
                          key={r.rowNumber}
                          className={cn(
                            r.action === "skip" && "text-muted-foreground",
                          )}
                        >
                          <td className="px-2 py-1.5 font-semibold">
                            {r.company}
                          </td>
                          <td className="px-2 py-1.5">
                            {r.action === "skip"
                              ? "Skip"
                              : r.action === "create"
                                ? "New"
                                : "Update"}
                          </td>
                          <td className="px-2 py-1.5">
                            {r.action === "skip"
                              ? r.reason
                              : `${r.sheetStage} → ${r.stage}`}
                          </td>
                          <td className="px-2 py-1.5 tabular-nums">
                            {r.monthlyFee != null &&
                              `${money(r.monthlyFee)}/mo`}
                            {r.oneTimeFee != null &&
                              `${money(r.oneTimeFee)} one-time`}
                            {r.valueSource === "default" && " (estimate)"}
                          </td>
                          <td className="px-2 py-1.5">
                            {r.quoteNumbers.map((q) => `#${q}`).join(" ")}
                          </td>
                          <td className="px-2 py-1.5 text-amber-600">
                            {r.warnings.join("; ")}
                          </td>
                        </tr>
                      ))
                    : (result.rows as QuoteRow[]).map((r) => (
                        <tr key={r.quoteNumber}>
                          <td className="px-2 py-1.5 font-mono font-semibold">
                            #{r.quoteNumber}
                          </td>
                          <td className="px-2 py-1.5">{r.title}</td>
                          <td className="px-2 py-1.5">{r.forName}</td>
                          <td className="px-2 py-1.5 tabular-nums">
                            {r.total != null && money(r.total)}
                          </td>
                          <td className="px-2 py-1.5">{r.status}</td>
                          <td className="px-2 py-1.5">
                            {r.dealName ? (
                              `→ ${r.dealName} (${r.matchedBy?.replace("_", " ")})`
                            ) : (
                              <span className="text-muted-foreground">
                                Not linked: goes to Quotes to link
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => run.mutate(false)}
            disabled={!file || run.isPending}
          >
            {run.isPending && !run.variables ? (
              <Loader2 className="size-4 animate-spin" />
            ) : null}
            Check file
          </Button>
          <Button
            variant="brand"
            onClick={() => run.mutate(true)}
            disabled={!file || !result || result.applied || run.isPending}
          >
            {run.isPending && run.variables ? (
              <Loader2 className="size-4 animate-spin" />
            ) : null}
            Import
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
