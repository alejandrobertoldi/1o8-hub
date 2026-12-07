import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { teamDirectoryProfiles, users } from "@/lib/db/schema";

const STAFF_ROLES = ["owner", "super_admin", "admin", "editor", "viewer"] as const;

/**
 * Active team members expected to log time ("Logs time" on their Team card,
 * on by default), optionally limited to some people. Lets hour reports show
 * someone who logged nothing as 0 h instead of leaving them out.
 */
export async function teamWhoLogsTime(userIds?: string[]) {
  return db
    .select({ userId: users.id, name: users.name, email: users.email })
    .from(users)
    .leftJoin(teamDirectoryProfiles, eq(teamDirectoryProfiles.userId, users.id))
    .where(
      and(
        eq(users.employmentStatus, "active"),
        inArray(users.role, [...STAFF_ROLES]),
        sql`coalesce(${teamDirectoryProfiles.logsTime}, true)`,
        userIds ? inArray(users.id, userIds.length ? userIds : ["00000000-0000-0000-0000-000000000000"]) : undefined,
      ),
    )
    .orderBy(asc(users.name));
}
