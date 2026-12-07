"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { TeamDirectoryProfile } from "@/lib/db/schema";
import { EditableField } from "./editable-field";
import { MONTHS, daysInMonth, formatBirthday } from "@/lib/team/birthday";

const DAYS = [
  ["mon", "Mon"],
  ["tue", "Tue"],
  ["wed", "Wed"],
  ["thu", "Thu"],
  ["fri", "Fri"],
  ["sat", "Sat"],
  ["sun", "Sun"],
] as const;

const EMPLOYMENT_TYPES = ["Full Time Employee", "Independent Contractor", "Owner", "CEO"];

/**
 * The 1o8 directory facts on a person's card (team_directory_profiles).
 * Everyone sees them; admins edit them inline through PATCH
 * /api/team/directory/[userId] (partial, one field per save).
 */
export function DirectoryBlock({
  userId,
  directory,
  canEdit,
  canEditBirthday = canEdit,
}: {
  userId: string;
  directory: Pick<
    TeamDirectoryProfile,
    | "company"
    | "expertise"
    | "employmentType"
    | "location"
    | "timeZone"
    | "workDays"
    | "workStartLocal"
    | "workEndLocal"
    | "workStartChicago"
    | "workEndChicago"
    | "logsTime"
    | "birthday"
  > | null;
  canEdit: boolean;
  canEditBirthday?: boolean;
}) {
  const qc = useQueryClient();
  const patch = useMutation({
    mutationFn: async (body: Record<string, string | string[] | boolean | null>) => {
      const res = await fetch(`/api/team/directory/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Save failed");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["team-user", userId] });
      qc.invalidateQueries({ queryKey: ["team-directory-table"] });
      qc.invalidateQueries({ queryKey: ["team-birthdays"] });
      toast.success("Saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const save = (field: string) => (next: string | null) => patch.mutate({ [field]: next });
  const d = directory;
  const days = d?.workDays ?? [];

  return (
    <>
      <EditableField label="Company" value={d?.company ?? null} canWrite={canEdit} onSave={save("company")} />
      <EditableField label="Expertise" value={d?.expertise ?? null} canWrite={canEdit} onSave={save("expertise")} />
      <EditableField
        label="Type"
        value={d?.employmentType ?? null}
        options={[...new Set([...EMPLOYMENT_TYPES, ...(d?.employmentType ? [d.employmentType] : [])])]}
        allowClear
        canWrite={canEdit}
        onSave={save("employmentType")}
      />
      <div className="flex flex-col gap-1 py-1.5">
        <span className="text-[10px] font-bold uppercase text-muted-foreground">Logs time</span>
        <div className="flex gap-1.5">
          {([
            [true, "Yes"],
            [false, "No"],
          ] as const).map(([v, label]) => {
            const on = (d?.logsTime ?? true) === v;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                disabled={!canEdit || patch.isPending || on}
                onClick={() => patch.mutate({ logsTime: v })}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors disabled:cursor-default",
                  on ? "border-brand bg-brand text-brand-foreground" : "border-border text-muted-foreground",
                  canEdit && !on && "hover:text-foreground",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-muted-foreground">No = not expected to log hours (left out of compliance, capacity and reminders).</span>
      </div>
      <BirthdayField
        value={d?.birthday ?? null}
        canEdit={canEditBirthday}
        busy={patch.isPending}
        onSave={(birthday) => patch.mutate({ birthday })}
      />
      <EditableField label="Location" value={d?.location ?? null} canWrite={canEdit} onSave={save("location")} placeholder="Puebla, MX" />
      <EditableField label="Time zone (label)" value={d?.timeZone ?? null} canWrite={canEdit} onSave={save("timeZone")} placeholder="CST (UTC-6)" />
      <EditableField label="Local start" value={d?.workStartLocal ?? null} canWrite={canEdit} onSave={save("workStartLocal")} placeholder="09:00 AM" />
      <EditableField label="Local end" value={d?.workEndLocal ?? null} canWrite={canEdit} onSave={save("workEndLocal")} placeholder="05:00 PM" />
      <EditableField label="Chicago start" value={d?.workStartChicago ?? null} canWrite={canEdit} onSave={save("workStartChicago")} placeholder="09:00 AM" />
      <EditableField label="Chicago end" value={d?.workEndChicago ?? null} canWrite={canEdit} onSave={save("workEndChicago")} placeholder="05:00 PM" />
      <div className="flex flex-col gap-1 py-1.5">
        <span className="text-[10px] font-bold uppercase text-muted-foreground">Work days</span>
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map(([k, label]) => {
            const on = days.includes(k);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                disabled={!canEdit || patch.isPending}
                onClick={() => patch.mutate({ workDays: on ? days.filter((x) => x !== k) : [...days, k] })}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors disabled:cursor-default",
                  on ? "border-brand bg-brand text-brand-foreground" : "border-border text-muted-foreground",
                  canEdit && !on && "hover:text-foreground",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

/** Month + day pickers; no year, so nobody's age is shown. */
function BirthdayField({
  value,
  canEdit,
  busy,
  onSave,
}: {
  value: string | null;
  canEdit: boolean;
  busy: boolean;
  onSave: (mmdd: string | null) => void;
}) {
  const [m, d] = value ? value.split("-").map(Number) : [0, 0];
  const select = "rounded-md border bg-background px-2 py-1 text-sm disabled:opacity-60";
  const set = (month: number, day: number) => {
    if (!month) return onSave(null);
    const safeDay = Math.min(day || 1, daysInMonth(month));
    onSave(`${String(month).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`);
  };
  return (
    <div className="flex flex-col gap-1 py-1.5">
      <span className="text-[10px] font-bold uppercase text-muted-foreground">Birthday</span>
      {canEdit ? (
        <div className="flex items-center gap-1.5">
          <select aria-label="Birthday month" className={select} value={m} disabled={busy} onChange={(e) => set(Number(e.target.value), d)}>
            <option value={0}>—</option>
            {MONTHS.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
          <select aria-label="Birthday day" className={select} value={d} disabled={busy || !m} onChange={(e) => set(m, Number(e.target.value))}>
            {!m && <option value={0}>—</option>}
            {Array.from({ length: m ? daysInMonth(m) : 31 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <span className="text-sm">{formatBirthday(value) ?? "—"}</span>
      )}
      <span className="text-[11px] text-muted-foreground">Month and day only; shows on the team calendar.</span>
    </div>
  );
}
