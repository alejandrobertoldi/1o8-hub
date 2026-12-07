import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { orgPositions, users } from "@/lib/db/schema";
import { leadFor } from "@/lib/hours/weekly-compliance";
import { listOrgSeats } from "./org-chart";

/** Who a person reports to, per the org chart (the nearest seat above held by someone else). */
export async function managerOf(userId: string) {
  return leadFor(userId, await listOrgSeats());
}

export class ManagerError extends Error {}

/**
 * Makes `managerId` this person's manager in the org chart: their seat moves
 * under the manager's seat, or a seat is created there when they have none.
 */
export async function setManager(userId: string, managerId: string) {
  if (userId === managerId) throw new ManagerError("Someone can't be their own manager.");
  const seats = await db
    .select({ id: orgPositions.id, parentId: orgPositions.parentId, userId: orgPositions.userId, area: orgPositions.area })
    .from(orgPositions)
    .orderBy(asc(orgPositions.sortOrder), asc(orgPositions.createdAt));
  const managerSeat = seats.find((s) => s.userId === managerId);
  if (!managerSeat) {
    const [m] = await db.select({ name: users.name }).from(users).where(eq(users.id, managerId)).limit(1);
    throw new ManagerError(`${m?.name ?? "That person"} has no seat in the org chart yet. Add them there first.`);
  }
  const ownSeat = seats.find((s) => s.userId === userId);
  if (ownSeat) {
    // The manager's seat can't sit under this person's seat.
    const parentOf = new Map(seats.map((s) => [s.id, s.parentId]));
    for (let p: string | null | undefined = managerSeat.id; p; p = parentOf.get(p))
      if (p === ownSeat.id) throw new ManagerError("That person reports to this one; change their manager first.");
    await db
      .update(orgPositions)
      .set({ parentId: managerSeat.id, updatedAt: new Date() })
      .where(eq(orgPositions.id, ownSeat.id));
    return { moved: true };
  }
  const [me] = await db.select({ jobTitle: users.jobTitle }).from(users).where(eq(users.id, userId)).limit(1);
  const [{ next }] = await db
    .select({ next: sql<number>`coalesce(max(${orgPositions.sortOrder}), -1) + 1`.mapWith(Number) })
    .from(orgPositions)
    .where(eq(orgPositions.parentId, managerSeat.id));
  await db.insert(orgPositions).values({
    title: me?.jobTitle?.trim() || "Team member",
    parentId: managerSeat.id,
    userId,
    area: managerSeat.area,
    sortOrder: next,
  });
  return { moved: false };
}
