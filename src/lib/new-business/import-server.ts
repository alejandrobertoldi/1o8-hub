import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { newBusinessOpportunities, users } from "@/lib/db/schema";
import { stageLabel } from ".";
import { createOpportunity, dealsForImport, updateOpportunity } from "./server";
import { mapProspects } from "./sheet-import";

const STAFF = ["owner", "super_admin", "admin", "editor", "viewer"] as const;

/**
 * Imports the Prospects tab (CSV) of Aalap's tracker: 1O8 rows only. A dry
 * run lists what would be created, updated or skipped; `apply` saves it. A
 * re-run updates the same deals, so the hub can catch up until the sheet stops.
 */
export async function importProspects(
  csv: string,
  apply: boolean,
  actorId: string,
) {
  const owners = (
    await db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(inArray(users.role, STAFF))
      .orderBy(asc(users.name))
  ).map((u) => ({ id: u.id, name: u.name ?? u.email }));
  const { rows, missingHeaders } = mapProspects(csv, owners);
  if (missingHeaders.length)
    return {
      error: `The file has no ${missingHeaders.join(", ")} column. Download the Prospects tab as CSV.`,
    };
  const existing = await dealsForImport();
  const plan = rows.map((r) => {
    const id = r.values
      ? (existing.byKey.get(r.key) ??
        existing.byName.get(
          r.company.toLowerCase().replace(/\s+/g, " ").trim(),
        ) ??
        null)
      : null;
    return {
      ...r,
      action: r.skipped
        ? ("skip" as const)
        : id
          ? ("update" as const)
          : ("create" as const),
      dealId: id,
    };
  });
  if (apply) {
    for (const p of plan) {
      if (!p.values) continue;
      if (p.dealId)
        await updateOpportunity(p.dealId, p.values, actorId).then(() =>
          setKey(p.dealId!, p.key),
        );
      else
        await createOpportunity(p.values, actorId, {
          importKey: p.key,
          createdAt: p.createdAt
            ? new Date(`${p.createdAt}T12:00:00Z`)
            : undefined,
        });
    }
  }
  return {
    created: plan.filter((p) => p.action === "create").length,
    updated: plan.filter((p) => p.action === "update").length,
    skipped: plan.filter((p) => p.action === "skip").length,
    rows: plan.map((p) => ({
      rowNumber: p.rowNumber,
      company: p.company,
      unit: p.unit,
      action: p.action,
      sheetStage: p.sheetStage,
      stage: p.values ? stageLabel(p.values.stage) : null,
      monthlyFee: p.values?.monthlyFee ?? null,
      oneTimeFee: p.values?.oneTimeFee ?? null,
      valueSource: p.values?.valueSource ?? null,
      quoteNumbers: p.values?.quoteNumbers ?? [],
      reason: p.skipped,
      warnings: p.warnings,
    })),
  };
}

async function setKey(id: string, key: string) {
  await db
    .update(newBusinessOpportunities)
    .set({ importKey: key })
    .where(eq(newBusinessOpportunities.id, id));
}
