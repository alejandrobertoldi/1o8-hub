"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MessageCircleQuestion } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Under a linked quote: log a customer question copied from Quotient (one the webhook didn't send). */
export function LogQuestion({ quoteId }: { quoteId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [by, setBy] = useState("");
  const [at, setAt] = useState(() => new Date().toISOString().slice(0, 10));
  const save = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/new-business/quotes/${quoteId}/questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, by, at: `${at}T12:00:00Z` }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not save");
    },
    onSuccess: () => {
      setOpen(false);
      setText("");
      setBy("");
      qc.invalidateQueries({ queryKey: ["new-business-questions"] });
      toast.success("Question logged: it shows at the top of New Business until marked answered");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!open)
    return (
      <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline" onClick={() => setOpen(true)}>
        <MessageCircleQuestion className="size-3" /> Log a customer question
      </button>
    );
  return (
    <div className="mt-1 space-y-1.5 rounded-lg border bg-muted/30 p-2">
      <textarea
        className="min-h-16 w-full rounded-md border bg-background p-2 text-xs"
        placeholder="Paste the question from Quotient"
        aria-label="Question"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <input className="h-7 flex-1 rounded-md border bg-background px-2 text-xs" placeholder="Asked by" aria-label="Asked by" value={by} onChange={(e) => setBy(e.target.value)} />
        <input type="date" className="h-7 rounded-md border bg-background px-2 text-xs" aria-label="Asked on" value={at} onChange={(e) => setAt(e.target.value)} />
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button size="sm" disabled={!text.trim() || save.isPending} onClick={() => save.mutate()}>
          Log question
        </Button>
      </div>
    </div>
  );
}
