import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aac, clientOnboardingSteps } from "@/lib/db/schema";
import { CHECK_FIELD_PREFIX } from "./checklist";

/** Profile items (Operations block) that mirror an onboarding step. */
export const PROFILE_ITEM_STEP: Record<string, string> = {
  ops_asana: "setup_asana",
  ops_drive: "drive_folders",
  ops_welcome_email: "send_onboarding_email",
};

export const PROFILE_NA_REASON = "Not applicable (marked N/A in the client profile)";

/**
 * Keeps the onboarding step in step with its profile item when the item's
 * `Onboarding: <key>` mark is written:
 *  - "na"   → the step is skipped (unless it is already completed);
 *  - "done" → the step is completed (welcome email checked by hand);
 *  - ""     → a skipped step goes back to pending, and a step completed from
 *             the profile does too (Undo).
 */
export async function syncProfileMarkToStep(clientIdCode: string, field: string, value: string, who: string): Promise<void> {
  if (!field.startsWith(CHECK_FIELD_PREFIX)) return;
  const stepKey = PROFILE_ITEM_STEP[field.slice(CHECK_FIELD_PREFIX.length)];
  if (!stepKey) return;

  const [row] = await db
    .select({ status: clientOnboardingSteps.status, metadata: clientOnboardingSteps.metadata })
    .from(clientOnboardingSteps)
    .where(and(eq(clientOnboardingSteps.clientIdCode, clientIdCode), eq(clientOnboardingSteps.stepKey, stepKey)))
    .limit(1);
  const meta = (row?.metadata ?? {}) as Record<string, unknown>;
  const now = new Date();
  const mark = value.trim().toLowerCase();

  let set: Partial<typeof clientOnboardingSteps.$inferInsert> | null = null;
  if (mark === "na") {
    if (row?.status === "completed") return;
    set = { status: "skipped", completedAt: now, completedBy: who, metadata: { ...meta, skipReason: PROFILE_NA_REASON, skippedBy: who, skippedAt: now.toISOString(), fromProfile: true }, updatedAt: now };
  } else if (mark === "done") {
    if (row?.status === "completed") return;
    set = { status: "completed", completedAt: now, completedBy: who, metadata: { ...meta, fromProfile: true }, updatedAt: now };
  } else if (row && (row.status === "skipped" || (row.status === "completed" && meta.fromProfile === true))) {
    const rest = { ...meta };
    for (const k of ["skipReason", "skippedBy", "skippedAt", "fromProfile"]) delete rest[k];
    set = { status: "pending", completedAt: null, completedBy: null, metadata: rest, updatedAt: now };
  }
  if (!set) return;

  await db
    .insert(clientOnboardingSteps)
    .values({ clientIdCode, stepKey, ...set })
    .onConflictDoUpdate({ target: [clientOnboardingSteps.clientIdCode, clientOnboardingSteps.stepKey], set });
}

/** "Undo skip" on the onboarding page also clears the profile item's N/A, so both sides agree. */
export async function clearProfileNaForStep(clientIdCode: string, stepKey: string): Promise<void> {
  const item = Object.keys(PROFILE_ITEM_STEP).find((k) => PROFILE_ITEM_STEP[k] === stepKey);
  if (!item) return;
  const field = `${CHECK_FIELD_PREFIX}${item}`;
  const [client] = await db.select({ rawData: aac.rawData }).from(aac).where(eq(aac.clientIdCode, clientIdCode)).limit(1);
  const raw = (client?.rawData ?? {}) as Record<string, string>;
  if (String(raw[field] ?? "").trim().toLowerCase() !== "na") return;
  await db.update(aac).set({ rawData: { ...raw, [field]: "" }, updatedAt: new Date() }).where(eq(aac.clientIdCode, clientIdCode));
}
