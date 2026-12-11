"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, Loader2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { periodLabel } from "@/lib/client-report/period";

async function call(method: "POST" | "DELETE", body: object) {
  const res = await fetch("/api/reports/monthly/skip", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Could not save");
}

/** "No report" override: this month only, or from this month on (e.g. a brand that hasn't launched). */
export function SkipReportButton({ code, name, period, reportStatus }: { code: string; name: string; period: string; reportStatus?: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"month" | "onward">("month");
  const [reason, setReason] = useState("");
  const save = useMutation({
    mutationFn: () => call("POST", { code, period, mode, reason, deleteReport: !!reportStatus }),
    onSuccess: () => {
      setOpen(false);
      setReason("");
      qc.invalidateQueries({ queryKey: ["client-reports"] });
      qc.invalidateQueries({ queryKey: ["me-dashboard"] });
      toast.success(`${reportStatus ? "Report deleted. " : ""}${name}: no report ${mode === "month" ? `for ${periodLabel(period)}` : `from ${periodLabel(period)} on`}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="ghost" className="text-muted-foreground" title="This client doesn't need a report this month">
          <Ban className="size-4" /> No report
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3">
        <div>
          <p className="text-sm font-semibold">No report for {name}</p>
          <p className="text-xs text-muted-foreground">It leaves the missing count and nobody is reminded to write it.</p>
        </div>
        {reportStatus && (
          <p className="rounded-md border border-brand-red/40 bg-brand-red/5 px-2.5 py-2 text-xs text-brand-red">
            The {periodLabel(period)} report already exists ({reportStatus.replace(/_/g, " ")}). Saving deletes it, with its texts and
            review history. This can&apos;t be undone.
          </p>
        )}
        <div className="space-y-1.5 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" checked={mode === "month"} onChange={() => setMode("month")} />
            Only {periodLabel(period)}
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={mode === "onward"} onChange={() => setMode("onward")} />
            From {periodLabel(period)} on, until turned back on
          </label>
        </div>
        <input
          className="h-8 w-full rounded-md border bg-background px-2 text-sm"
          placeholder="Why? e.g. signed in December, not launched yet"
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !reportStatus && save.mutate()}
        />
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button size="sm" variant={reportStatus ? "destructive" : "default"} disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="size-4 animate-spin" />} {reportStatus ? "Delete report & save" : "Save"}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Turns the report back on for this month (and after, for an open-ended skip). */
export function UnskipReportButton({ code, name, period }: { code: string; name: string; period: string }) {
  const qc = useQueryClient();
  const undo = useMutation({
    mutationFn: () => call("DELETE", { code, period }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-reports"] });
      toast.success(`${name}: report needed for ${periodLabel(period)} again`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Button size="sm" variant="ghost" disabled={undo.isPending} onClick={() => undo.mutate()} title="This client needs a report this month after all">
      {undo.isPending ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />} Needs report
    </Button>
  );
}
