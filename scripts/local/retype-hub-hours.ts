/**
 * Moves one person's past 1o8 Hub work to the "1o8 Hub" department (added
 * 2026-12-01). An entry counts as Hub work when it is on the 1o8 Hub project
 * (1O890007), or it is 1o8 internal time whose note / task names the hub.
 * Time Off entries are never touched.
 *
 * Dry run by default: prints every match and writes
 * hours-hub-retype-{prod,local}.csv to review. Nothing changes without --apply.
 *
 *   npm run hours:retype-hub -- --email someone@1o8.agency            # local DB
 *   npm run hours:retype-hub -- --email someone@1o8.agency --prod     # production
 *   ... --exclude <id,id>   leave these entries as they are (CSV last column)
 *   ... --project-only      only entries on 1O890007, ignore the note match
 *   ... --apply             write the change
 *
 * Undo for single entries (only this person's, only ones now in "1o8 Hub"):
 *   ... --restore "<id>=Internal Meetings,<id>=Strategy & Planning" [--apply]
 */
import { config } from "dotenv";
import { writeFileSync } from "node:fs";
config({ path: ".env.local" });

const HUB_DEPARTMENT = "1o8 Hub";
const HUB_PROJECT = "1O890007";
const HUB_WORDS = /\b(1o8 ?hub|the hub|hub)\b/i;

function arg(name: string) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const prod = process.argv.includes("--prod");
  if (prod) {
    const url = process.env.SUPABASE_DATABASE_URL;
    if (!url) throw new Error("SUPABASE_DATABASE_URL is missing from .env.local");
    process.env.DATABASE_URL = url;
    process.env.DB_POOLER = "transaction";
  }
  const email = arg("--email")?.trim().toLowerCase();
  if (!email) throw new Error("--email is required");
  const exclude = new Set((arg("--exclude") ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  const projectOnly = process.argv.includes("--project-only");
  const apply = process.argv.includes("--apply");

  const { db } = await import("@/lib/db");
  const { timeLogs, users } = await import("@/lib/db/schema");
  const { and, eq, inArray, sql } = await import("drizzle-orm");
  const { INTERNAL_CLIENT_CODE, isWorkType } = await import("@/lib/time-logs/catalog");

  const [person] = await db.select({ id: users.id, name: users.name }).from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
  if (!person) throw new Error(`No user with email ${email}`);

  const restore = arg("--restore");
  if (restore) {
    const pairs = restore.split(",").map((p) => {
      const [id, dept] = p.split("=").map((s) => s.trim());
      if (!id || !isWorkType(dept)) throw new Error(`Bad --restore item "${p}" (want <id>=<department>)`);
      return { id, dept };
    });
    for (const { id, dept } of pairs) {
      const [row] = await db
        .select({ date: timeLogs.entryDate, hours: timeLogs.hours, department: timeLogs.department, note: timeLogs.note })
        .from(timeLogs)
        .where(and(eq(timeLogs.id, id), eq(timeLogs.userId, person.id)))
        .limit(1);
      if (!row) {
        console.log(`  ${id}: not found for ${email}, skipped`);
        continue;
      }
      if (row.department !== HUB_DEPARTMENT) {
        console.log(`  ${row.date} ${row.hours} h: already "${row.department}", skipped — ${row.note ?? ""}`);
        continue;
      }
      console.log(`  ${row.date} ${row.hours} h: ${HUB_DEPARTMENT} → ${dept} — ${row.note ?? ""}`);
      if (apply) await db.update(timeLogs).set({ department: dept, updatedAt: new Date() }).where(and(eq(timeLogs.id, id), eq(timeLogs.userId, person.id)));
    }
    console.log(apply ? "Restored." : "Dry run: nothing changed. Re-run with --apply to write it.");
    process.exit(0);
  }

  const logs = await db
    .select({
      id: timeLogs.id,
      date: timeLogs.entryDate,
      hours: timeLogs.hours,
      client: timeLogs.clientIdCode,
      department: timeLogs.department,
      project: timeLogs.projectNumber,
      task: timeLogs.projectName,
      note: timeLogs.note,
    })
    .from(timeLogs)
    .where(eq(timeLogs.userId, person.id))
    .orderBy(timeLogs.entryDate);

  const hits = logs
    .filter((l) => l.department !== HUB_DEPARTMENT && l.department !== "Time Off" && !exclude.has(l.id))
    .map((l) => {
      if (l.project === HUB_PROJECT) return { ...l, why: "1o8 Hub project" };
      if (!projectOnly && l.client === INTERNAL_CLIENT_CODE) {
        const w = HUB_WORDS.exec(`${l.note ?? ""} ${l.task ?? ""}`)?.[0];
        if (w) return { ...l, why: `1o8 time mentioning "${w}"` };
      }
      return null;
    })
    .filter((h): h is NonNullable<typeof h> => h !== null);

  const total = hits.reduce((a, h) => a + Number(h.hours), 0);
  console.log(`${person.name ?? email}: ${logs.length} entries; ${hits.length} to move to "${HUB_DEPARTMENT}" (${total.toFixed(2)} h)\n`);
  const byDept = new Map<string, number>();
  for (const h of hits) byDept.set(h.department, (byDept.get(h.department) ?? 0) + Number(h.hours));
  for (const [d, h] of [...byDept].sort((a, b) => b[1] - a[1])) console.log(`  from ${d.padEnd(24)} ${h.toFixed(2)} h`);
  console.log();
  for (const h of hits.slice(0, 40)) {
    console.log(`  ${h.date}  ${String(h.hours).padStart(5)} h  ${h.client}/${h.project}  ${h.department} → ${HUB_DEPARTMENT}  · ${h.why}${h.note ? `  — ${h.note.slice(0, 60)}` : ""}`);
  }
  if (hits.length > 40) console.log(`  … ${hits.length - 40} more in the CSV`);

  const csvPath = `hours-hub-retype-${prod ? "prod" : "local"}.csv`;
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  writeFileSync(
    csvPath,
    ["date,hours,client,project,department,task,note,why,id", ...hits.map((h) => [h.date, h.hours, h.client, h.project, h.department, h.task, h.note, h.why, h.id].map(esc).join(","))].join("\n"),
  );
  console.log(`\nWrote ${csvPath}`);

  if (!apply) {
    console.log("Dry run: nothing changed. Re-run with --apply to write it.");
    process.exit(0);
  }
  if (hits.length) {
    await db
      .update(timeLogs)
      .set({ department: HUB_DEPARTMENT, updatedAt: new Date() })
      .where(and(eq(timeLogs.userId, person.id), inArray(timeLogs.id, hits.map((h) => h.id))));
  }
  console.log(`Updated ${hits.length} entries.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
