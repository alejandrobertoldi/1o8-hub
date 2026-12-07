"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { stageLabel, type OpportunityView, type StageId } from "@/lib/new-business";

export type PendingMove = { deal: OpportunityView; stage: StageId };
export type MoveBody = { stage: StageId; stageNote: string; nextStep?: string | null; nextStepDate?: string | null };

/**
 * Moving a deal asks what happened and why (it goes in the deal's log), and
 * offers to set the next step while you're at it.
 */
export function MoveDialog({
  move,
  saving,
  onClose,
  onConfirm,
}: {
  move: PendingMove | null;
  saving: boolean;
  onClose: () => void;
  onConfirm: (body: MoveBody) => void;
}) {
  const [note, setNote] = useState("");
  const [nextStep, setNextStep] = useState(move?.deal.nextStep ?? "");
  const [nextStepDate, setNextStepDate] = useState(move?.deal.nextStepDate ?? "");
  if (!move) return null;
  const { deal, stage } = move;
  const nextChanged = nextStep !== (deal.nextStep ?? "") || nextStepDate !== (deal.nextStepDate ?? "");

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {deal.prospectName}: {stageLabel(deal.stage)} → {stageLabel(stage)}
          </DialogTitle>
          <DialogDescription>Say what happened and why it moves. It goes in the deal&apos;s log.</DialogDescription>
        </DialogHeader>
        <form
          id="nb-move"
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!note.trim()) return;
            onConfirm({
              stage,
              stageNote: note.trim(),
              ...(nextChanged ? { nextStep: nextStep.trim() || null, nextStepDate: nextStepDate || null } : {}),
            });
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="nb-move-note">What happened</Label>
            <Textarea
              id="nb-move-note"
              autoFocus
              required
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Capability meeting held with Sara; they want an audit of paid social first"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
            <div className="space-y-1">
              <Label htmlFor="nb-move-next">Next step</Label>
              <Input id="nb-move-next" value={nextStep} onChange={(e) => setNextStep(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="nb-move-date">Date</Label>
              <Input id="nb-move-date" type="date" value={nextStepDate} onChange={(e) => setNextStepDate(e.target.value)} />
            </div>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="brand" type="submit" form="nb-move" disabled={saving || !note.trim()}>
            {saving ? "Moving…" : `Move to ${stageLabel(stage)}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
