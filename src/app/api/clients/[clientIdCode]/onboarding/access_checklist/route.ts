import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getAuthSession } from "@/lib/auth-db";
import { db } from "@/lib/db";
import { clientOnboardingSteps } from "@/lib/db/schema";
import { hasAdminPowers } from "@/lib/roles";
import { getErrorMessage } from "@/lib/api-utils";
import { docUrl, ensureAccessChecklist } from "@/lib/onboarding/access-checklist-server";
import { googleDocIdFrom } from "@/lib/onboarding/access-checklist";
import { driveClient } from "@/lib/drive-client";
import { syncGanttOnStepComplete } from "@/lib/onboarding/sync-gantt";

const STEP = "access_checklist";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function currentMeta(clientIdCode: string): Promise<Record<string, unknown>> {
  const [row] = await db
    .select({ metadata: clientOnboardingSteps.metadata })
    .from(clientOnboardingSteps)
    .where(and(eq(clientOnboardingSteps.clientIdCode, clientIdCode), eq(clientOnboardingSteps.stepKey, STEP)))
    .limit(1);
  return { ...((row?.metadata as Record<string, unknown> | null) ?? {}) };
}

async function save(clientIdCode: string, by: string, metadata: Record<string, unknown>) {
  const now = new Date();
  await db
    .insert(clientOnboardingSteps)
    .values({ clientIdCode, stepKey: STEP, status: "completed", completedAt: now, completedBy: by, metadata })
    .onConflictDoUpdate({
      target: [clientOnboardingSteps.clientIdCode, clientOnboardingSteps.stepKey],
      set: { status: "completed", completedAt: now, completedBy: by, metadata, updatedAt: now },
    });
  await syncGanttOnStepComplete(clientIdCode, STEP);
}

/**
 * POST {}                 — find the client's checklist doc in Drive, or create it
 * POST { docUrl }         — link a doc made by hand
 * POST { share: string[] } — give these client contacts edit access (no Google email)
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ clientIdCode: string }> }) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminPowers(session.user.role) && session.user.role !== "editor") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { clientIdCode } = await params;
  const by = session.user.email ?? session.user.name ?? "unknown";
  const body = await req.json().catch(() => ({}));
  const meta = await currentMeta(clientIdCode);

  try {
    if (Array.isArray(body.share)) {
      const docId = typeof meta.docId === "string" ? meta.docId : null;
      if (!docId) return NextResponse.json({ error: "Create or link the checklist first" }, { status: 400 });
      const emails = [...new Set(body.share.map((e: unknown) => String(e ?? "").trim().toLowerCase()).filter(Boolean))] as string[];
      const bad = emails.filter((e) => !EMAIL_RE.test(e));
      if (bad.length || emails.length === 0) return NextResponse.json({ error: bad.length ? `Not an email: ${bad.join(", ")}` : "Pick at least one contact" }, { status: 400 });
      const failed: string[] = [];
      for (const email of emails) {
        await driveClient.shareWithUser(docId, email, "writer").catch(() => failed.push(email));
      }
      const shared = emails.filter((e) => !failed.includes(e));
      const sharedWith = [...new Set([...((meta.sharedWith as string[] | undefined) ?? []), ...shared])];
      await save(clientIdCode, by, { ...meta, sharedWith });
      if (failed.length) {
        return NextResponse.json({ error: `Drive refused to share with ${failed.join(", ")} (the Team Drive may block outside sharing). Share it from Drive instead.`, sharedWith }, { status: 207 });
      }
      return NextResponse.json({ success: true, sharedWith });
    }

    if (typeof body.docUrl === "string") {
      const id = googleDocIdFrom(body.docUrl);
      if (!id) return NextResponse.json({ error: "That doesn't look like a Google Doc link" }, { status: 400 });
      const file = await driveClient.getFile(id, "id,name").catch(() => null);
      await save(clientIdCode, by, { ...meta, docId: id, url: docUrl(id), name: file?.name ?? null, linkedManually: true });
      return NextResponse.json({ success: true, url: docUrl(id) });
    }

    const doc = await ensureAccessChecklist(clientIdCode);
    await save(clientIdCode, by, { ...meta, docId: doc.docId, url: doc.url, name: doc.name, createdByHub: doc.created });
    return NextResponse.json({ success: true, ...doc });
  } catch (err) {
    return NextResponse.json({ error: getErrorMessage(err) }, { status: 500 });
  }
}
