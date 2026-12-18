import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aac, clientOnboardingSteps, driveFolders, users } from "@/lib/db/schema";
import { WELCOME_TEAM_ROLES, buildWelcomeEmail, type WelcomeTeamMember } from "./welcome-email";

/** A person's work address: their @1o8.agency row when they have several (the rebrand left two). */
export function pickWorkEmail(rows: { name: string | null; email: string }[], name: string): string | null {
  const n = name.trim().toLowerCase();
  const mine = rows.filter((r) => (r.name ?? "").trim().toLowerCase() === n).map((r) => r.email);
  return mine.find((e) => e.toLowerCase().endsWith("@1o8.agency")) ?? mine[0] ?? null;
}

/** The welcome email for a client, built from its team, contact and Drive folder. */
export async function loadWelcomeEmail(clientIdCode: string, bookingUrl?: string | null) {
  const [client, folder, people, checklist] = await Promise.all([
    db
      .select({ clientName: aac.clientName, rawData: aac.rawData })
      .from(aac)
      .where(eq(aac.clientIdCode, clientIdCode))
      .limit(1)
      .then((r) => r[0]),
    db
      .select({ driveFolderId: driveFolders.driveFolderId })
      .from(driveFolders)
      .where(and(eq(driveFolders.clientIdCode, clientIdCode), eq(driveFolders.folderType, "client")))
      .limit(1)
      .then((r) => r[0]),
    db.select({ name: users.name, email: users.email }).from(users),
    db
      .select({ metadata: clientOnboardingSteps.metadata })
      .from(clientOnboardingSteps)
      .where(and(eq(clientOnboardingSteps.clientIdCode, clientIdCode), eq(clientOnboardingSteps.stepKey, "access_checklist")))
      .limit(1)
      .then((r) => (r[0]?.metadata ?? {}) as Record<string, unknown>),
  ]);
  const checklistShared = Array.isArray(checklist.sharedWith) && checklist.sharedWith.length > 0;
  const raw = (client?.rawData ?? {}) as Record<string, string | undefined>;
  const team: (WelcomeTeamMember & { key: string })[] = [];
  for (const r of WELCOME_TEAM_ROLES) {
    const name = String(raw[r.key] ?? "").trim();
    if (name) team.push({ key: r.key, role: r.label, name, email: pickWorkEmail(people, name) });
  }
  const accountManager = team.find((m) => m.key === "AccountManager_MF") ?? null;
  const contactFull = String(raw.ClientContactName1 ?? "").trim();
  const recipients: string[] = [];
  for (let i = 1; i <= 5; i++) {
    const e = String(raw[`ClientContactEmail${i}`] ?? "").trim();
    if (e) recipients.push(e);
  }
  const clientName = client?.clientName || clientIdCode;
  const email = buildWelcomeEmail({
    clientName,
    contactName: contactFull ? contactFull.split(/\s+/)[0] : null,
    accountManager,
    team: team.map(({ role, name, email }) => ({ role, name, email })),
    bookingUrl: bookingUrl?.trim() || null,
    driveFolderUrl: folder?.driveFolderId ? `https://drive.google.com/drive/folders/${folder.driveFolderId}` : null,
    accessChecklistUrl: checklistShared && typeof checklist.url === "string" ? checklist.url : null,
    rawData: raw,
  });
  return { ...email, replyTo: accountManager?.email ?? null, recipients, hasAccountManager: !!accountManager };
}
