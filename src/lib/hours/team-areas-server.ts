import { inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { listOrgSeats } from "@/lib/team/org-chart";
import { areaHeads, groupByTeam, teamResolver } from "./team-areas";

/** Each person's team plus each team's head, from the org chart (departments as fallback). */
export async function teamContext(userIds: string[]) {
  const [seats, depts] = await Promise.all([
    listOrgSeats(),
    userIds.length
      ? db.select({ id: users.id, departments: users.departments }).from(users).where(inArray(users.id, userIds))
      : Promise.resolve([] as { id: string; departments: string[] | null }[]),
  ]);
  const deptsOf = new Map(depts.map((d) => [d.id, (d.departments ?? []) as string[]]));
  return { teamOf: teamResolver(seats, (id) => deptsOf.get(id) ?? []), heads: areaHeads(seats) };
}

/** People grouped into the org chart's area teams (Creative, Web, Paid Media…). */
export async function hoursTeams(userIds: string[]) {
  const [seats, depts] = await Promise.all([
    listOrgSeats(),
    userIds.length
      ? db.select({ id: users.id, departments: users.departments }).from(users).where(inArray(users.id, userIds))
      : Promise.resolve([] as { id: string; departments: string[] | null }[]),
  ]);
  const deptsOf = new Map(depts.map((d) => [d.id, (d.departments ?? []) as string[]]));
  return groupByTeam(userIds, teamResolver(seats, (id) => deptsOf.get(id) ?? []));
}
