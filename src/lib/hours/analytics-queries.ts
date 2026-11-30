import { db } from "@/lib/db";
import { timeLogs, users } from "@/lib/db/schema";
import { and, asc, eq, gte, inArray, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { INTERNAL_CLIENT_CODE } from "@/lib/my-dashboard/asana-map";
import { BILLING_TYPES, PTO_REPORT_CODE } from "@/lib/time-logs/catalog";

/**
 * Hours Analytics (MarketFoundry's Admin Hours dashboard) over 1o8's time
 * logs — what My Timesheet writes. MF's version read `time_entries` (clock
 * in/out + category); here the category is the log's department, there is
 * no start/end clock, and 1o8's own time (client code "1O8") is reported as
 * "INTERNAL", the code the dashboard uses for the agency's own hours.
 */

const DASHBOARD_INTERNAL = "INTERNAL";

/** Client code as the dashboard sees it: PTO / holidays apart ("PTO"), then 1o8's own time ("INTERNAL"). */
/**
 * The constants go in as SQL literals, not bound parameters: Postgres matches a
 * GROUP BY expression to the SELECT one only when they're identical, and two
 * sets of placeholders ($1 vs $7) make them different.
 */
const lit = (v: string) => sql.raw(`'${v.replace(/'/g, "''")}'`);
const clientCode = sql<string>`case when ${timeLogs.billingType} = ${lit(BILLING_TYPES.pto)} then ${lit(PTO_REPORT_CODE)} when ${timeLogs.clientIdCode} = ${lit(INTERNAL_CLIENT_CODE)} then ${lit(DASHBOARD_INTERNAL)} else ${timeLogs.clientIdCode} end`;

/** Filter on dashboard client codes ("PTO" and "INTERNAL" split 1O8's logs by billing type). */
function clientFilter(codes: string[]): SQL | undefined {
  const real = codes.filter((c) => c !== PTO_REPORT_CODE && c !== DASHBOARD_INTERNAL);
  return or(
    real.length ? inArray(timeLogs.clientIdCode, real) : undefined,
    codes.includes(PTO_REPORT_CODE) ? eq(timeLogs.billingType, BILLING_TYPES.pto) : undefined,
    codes.includes(DASHBOARD_INTERNAL) ? and(eq(timeLogs.clientIdCode, INTERNAL_CLIENT_CODE), ne(timeLogs.billingType, BILLING_TYPES.pto)) : undefined,
  );
}

/** Comments column: project, then the note. */
const noteText = sql<string | null>`nullif(concat_ws(' — ', nullif(${timeLogs.projectName}, ''), nullif(${timeLogs.note}, '')), '')`;

function filters(opts: {
  from?: string;
  to?: string;
  entryDate?: string;
  userIds?: string[];
  clientIdCodes?: string[];
  categories?: string[];
}): SQL | undefined {
  const { from, to, entryDate, userIds, clientIdCodes, categories } = opts;
  return and(
    from ? gte(timeLogs.entryDate, from) : undefined,
    to ? lte(timeLogs.entryDate, to) : undefined,
    entryDate ? eq(timeLogs.entryDate, entryDate) : undefined,
    userIds?.length ? inArray(timeLogs.userId, userIds) : undefined,
    clientIdCodes?.length ? clientFilter(clientIdCodes) : undefined,
    categories?.length ? inArray(timeLogs.department, categories) : undefined,
  );
}

export function summaryRows(from: string, to: string, categories?: string[], userIds?: string[]) {
  return db
    .select({
      userId: timeLogs.userId,
      userName: users.name,
      userEmail: users.email,
      clientIdCode: clientCode,
      totalHours: sql<string>`sum(${timeLogs.hours})`,
    })
    .from(timeLogs)
    .innerJoin(users, eq(users.id, timeLogs.userId))
    .where(filters({ from, to, categories, userIds }))
    .groupBy(timeLogs.userId, users.name, users.email, clientCode);
}

/** Hours grouped by member × client × department (the department breakdown; the UI scopes it to 1o8's own time or all hours). */
export function departmentBreakdownRows(from: string, to: string, categories?: string[], userIds?: string[]) {
  return db
    .select({
      userId: timeLogs.userId,
      userName: users.name,
      userEmail: users.email,
      clientIdCode: clientCode,
      category: timeLogs.department,
      totalHours: sql<string>`sum(${timeLogs.hours})`,
      entryCount: sql<number>`count(*)::int`,
    })
    .from(timeLogs)
    .innerJoin(users, eq(users.id, timeLogs.userId))
    .where(filters({ from, to, categories, userIds }))
    .groupBy(timeLogs.userId, users.name, users.email, clientCode, timeLogs.department);
}

export function categoriesInRange(from: string, to: string, userIds?: string[]) {
  return db
    .selectDistinct({ category: timeLogs.department })
    .from(timeLogs)
    .where(filters({ from, to, userIds }))
    .orderBy(asc(timeLogs.department));
}

export function drillDays(from: string, to: string, userId: string, clientIdCode: string, categories?: string[]) {
  return db
    .select({
      entryDate: timeLogs.entryDate,
      hours: sql<string>`sum(${timeLogs.hours})`,
    })
    .from(timeLogs)
    .where(filters({ from, to, userIds: [userId], clientIdCodes: [clientIdCode], categories }))
    .groupBy(timeLogs.entryDate)
    .orderBy(asc(timeLogs.entryDate));
}

/** Hours per day per member or client; `userIds` scopes it to some people (one's own "My hours"). */
export function summaryByDay(from: string, to: string, dimension: "member" | "client", categories?: string[], userIds?: string[]) {
  if (dimension === "client") {
    return db
      .select({
        key: clientCode,
        keyName: sql<string | null>`${clientCode}`,
        entryDate: timeLogs.entryDate,
        totalHours: sql<string>`sum(${timeLogs.hours})`,
      })
      .from(timeLogs)
      .where(filters({ from, to, categories, userIds }))
      .groupBy(clientCode, timeLogs.entryDate)
      .orderBy(asc(timeLogs.entryDate));
  }
  return db
    .select({
      key: timeLogs.userId,
      keyName: users.name,
      entryDate: timeLogs.entryDate,
      totalHours: sql<string>`sum(${timeLogs.hours})`,
    })
    .from(timeLogs)
    .innerJoin(users, eq(users.id, timeLogs.userId))
    .where(filters({ from, to, categories, userIds }))
    .groupBy(timeLogs.userId, users.name, timeLogs.entryDate)
    .orderBy(asc(timeLogs.entryDate));
}

const entryColumns = {
  id: timeLogs.id,
  entryDate: timeLogs.entryDate,
  startTime: sql<string>`''`,
  endTime: sql<string>`''`,
  hours: timeLogs.hours,
  note: noteText,
  category: timeLogs.department,
  clientIdCode: clientCode,
  userId: timeLogs.userId,
  userName: users.name,
  userEmail: users.email,
};

/** All logs for a single day, optionally scoped to a member and/or client. */
export function drillDayEntries(opts: { entryDate: string; userId?: string; userIds?: string[]; clientIdCode?: string; categories?: string[] }) {
  const { entryDate, userId, userIds, clientIdCode, categories } = opts;
  return db
    .select(entryColumns)
    .from(timeLogs)
    .innerJoin(users, eq(timeLogs.userId, users.id))
    .where(
      filters({
        entryDate,
        userIds: userId ? [userId] : userIds,
        clientIdCodes: clientIdCode ? [clientIdCode] : undefined,
        categories,
      }),
    )
    .orderBy(asc(users.name), asc(timeLogs.clientIdCode), asc(timeLogs.createdAt));
}

/** Chronological logs across a date range, optionally scoped to a member and/or client. */
export function drillRangeEntries(opts: { from: string; to: string; userId?: string; userIds?: string[]; clientIdCode?: string; categories?: string[] }) {
  const { from, to, userId, userIds, clientIdCode, categories } = opts;
  return db
    .select(entryColumns)
    .from(timeLogs)
    .innerJoin(users, eq(timeLogs.userId, users.id))
    .where(
      filters({
        from,
        to,
        userIds: userId ? [userId] : userIds,
        clientIdCodes: clientIdCode ? [clientIdCode] : undefined,
        categories,
      }),
    )
    .orderBy(asc(timeLogs.entryDate), asc(users.name), asc(timeLogs.createdAt));
}

/** Every log in range matching the dashboard filters (empty list = no filter). */
export function adminExportEntries(opts: { from: string; to: string; userIds?: string[]; clientIdCodes?: string[]; categories?: string[] }) {
  return db
    .select({
      entryDate: timeLogs.entryDate,
      hours: timeLogs.hours,
      clientIdCode: clientCode,
      department: timeLogs.department,
      projectNumber: timeLogs.projectNumber,
      projectName: timeLogs.projectName,
      billingType: timeLogs.billingType,
      note: timeLogs.note,
      userName: users.name,
      userEmail: users.email,
    })
    .from(timeLogs)
    .innerJoin(users, eq(timeLogs.userId, users.id))
    .where(filters(opts))
    .orderBy(asc(users.name), asc(timeLogs.entryDate), asc(timeLogs.createdAt));
}
