import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { userDepartmentLeads, users } from "@/lib/db/schema";
import { listOrgSeats } from "@/lib/team/org-chart";
import { leadFor, type Lead } from "./weekly-compliance";

/**
 * Resolves each person's lead: the org chart first (nearest seat above held
 * by someone else), then the lead of a department they sit in.
 */
export async function leadResolver(userIds: string[]): Promise<(userId: string) => Lead | null> {
  const [seats, deptLeads, depts] = await Promise.all([
    listOrgSeats(),
    db
      .select({ department: userDepartmentLeads.department, id: users.id, name: users.name, email: users.email })
      .from(userDepartmentLeads)
      .innerJoin(users, eq(users.id, userDepartmentLeads.userId)),
    userIds.length
      ? db.select({ id: users.id, departments: users.departments }).from(users).where(inArray(users.id, userIds))
      : Promise.resolve([] as { id: string; departments: string[] | null }[]),
  ]);
  const deptsOf = new Map(depts.map((d) => [d.id, d.departments ?? []]));
  const leadByDept = new Map(deptLeads.map((l) => [l.department as string, { id: l.id, name: l.name ?? "—", email: l.email } satisfies Lead]));
  const deptLead = (userId: string) => {
    for (const d of deptsOf.get(userId) ?? []) {
      const l = leadByDept.get(d);
      if (l && l.id !== userId) return l;
    }
    return null;
  };
  return (userId) => leadFor(userId, seats, deptLead);
}
