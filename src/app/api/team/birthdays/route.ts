export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { and, eq, isNotNull } from "drizzle-orm";
import { getAuthSession } from "@/lib/auth-db";
import { db } from "@/lib/db";
import { teamDirectoryProfiles, users } from "@/lib/db/schema";

/** GET — every active team member's birthday (month-day only), for the calendar. */
export async function GET() {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "client" || session.user.role === "pending") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const rows = await db
    .select({ userId: users.id, name: users.name, birthday: teamDirectoryProfiles.birthday })
    .from(teamDirectoryProfiles)
    .innerJoin(users, eq(users.id, teamDirectoryProfiles.userId))
    .where(and(isNotNull(teamDirectoryProfiles.birthday), eq(users.employmentStatus, "active")));
  return NextResponse.json(rows.map((r) => ({ userId: r.userId, name: r.name ?? "—", birthday: r.birthday as string })));
}
