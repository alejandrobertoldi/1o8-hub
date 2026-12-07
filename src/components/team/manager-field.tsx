"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

type Member = { id: string; name: string | null; role: string | null; employmentStatus: string | null };
type Manager = { id: string; name: string; email: string | null } | null;

/**
 * "Reports to": the person's manager in the Team org chart. Changing it moves
 * their seat under the manager's seat (or adds one there). Hour reports by
 * team (Weekly compliance, Hours Analytics) follow it.
 */
export function ManagerField({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const { data } = useQuery<{ manager: Manager; canEdit: boolean }>({
    queryKey: ["team-manager", userId],
    queryFn: async () => {
      const res = await fetch(`/api/team/${userId}/manager`);
      if (!res.ok) throw new Error("Could not load the manager");
      return res.json();
    },
  });
  const { data: team } = useQuery<Member[]>({
    queryKey: ["team-members-for-manager"],
    queryFn: async () => {
      const res = await fetch("/api/team");
      return res.ok ? res.json() : [];
    },
    enabled: !!data?.canEdit,
  });
  const set = useMutation({
    mutationFn: async (managerId: string) => {
      const res = await fetch(`/api/team/${userId}/manager`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ managerId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not change the manager");
      return json;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["team-manager", userId] });
      qc.invalidateQueries({ queryKey: ["org-chart"] });
      toast.success("Manager saved; the org chart is updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const options = (team ?? [])
    .filter((m) => m.id !== userId && m.employmentStatus === "active" && !["client", "pending"].includes(m.role ?? ""))
    .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));

  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] font-bold uppercase text-muted-foreground">Reports to</span>
      {data?.canEdit ? (
        <select
          aria-label="Reports to"
          value={data.manager?.id ?? ""}
          disabled={set.isPending}
          onChange={(e) => e.target.value && set.mutate(e.target.value)}
          className="h-8 rounded-md border border-field-border bg-field-bg px-2 text-sm text-field-text"
        >
          <option value="">{data.manager ? data.manager.name : "Nobody set"}</option>
          {options.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      ) : (
        <span className="text-sm">{data?.manager?.name ?? "Nobody set"}</span>
      )}
      <span className="text-[11px] text-muted-foreground">From the Team org chart; changing it moves their seat there.</span>
    </div>
  );
}
