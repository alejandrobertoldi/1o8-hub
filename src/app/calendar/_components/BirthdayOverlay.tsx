"use client";

import { Cake } from "lucide-react";
import { birthdayInYear } from "@/lib/team/birthday";

export interface BirthdayRow {
  userId: string;
  name: string;
  /** "MM-DD" */
  birthday: string;
}

/** Birthdays landing on `cellKey` (YYYY-MM-DD). Exported for testing. */
export function birthdaysForCell(rows: BirthdayRow[], cellKey: string): BirthdayRow[] {
  const year = Number(cellKey.slice(0, 4));
  return rows.filter((r) => birthdayInYear(r.birthday, year) === cellKey);
}

/** Read-only birthday chip(s) for one day, in the 1o8 yellow. */
export function BirthdayOverlay({ rows, cellKey }: { rows: BirthdayRow[]; cellKey: string }) {
  const covering = birthdaysForCell(rows, cellKey);
  if (!covering.length) return null;
  return (
    <>
      {covering.map((r) => (
        <div
          key={r.userId}
          className="pointer-events-none flex w-full items-center gap-1.5 rounded-md border border-[#F7BF1D]/50 bg-[#F7BF1D]/15 px-1.5 py-1 text-[11px] font-medium text-foreground"
          title={`${r.name}'s birthday`}
        >
          <Cake className="size-3 shrink-0 text-[#F7BF1D]" />
          <span className="min-w-0 flex-1 truncate">{r.name.split(" ")[0]}&apos;s birthday</span>
        </div>
      ))}
    </>
  );
}
