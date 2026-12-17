import { hasAdminPowers } from "@/lib/roles";
/* eslint-disable react-doctor/async-parallel */
/* eslint-disable react-doctor/server-sequential-independent-await */
import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { db } from "@/lib/db";
import { aac, clientOnboardingSteps, driveFolders } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { createClientDriveFolders } from "@/lib/onboarding/create-drive-folders";
import { driveFolderIdFrom, resolveClientFolderParent } from "@/lib/onboarding/client-folder-routing";
import { syncGanttOnStepComplete } from "@/lib/onboarding/sync-gantt";
import { getErrorMessage } from "@/lib/api-utils";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ clientIdCode: string }> }
) {
  const session = await getAuthSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAdminPowers(session.user.role) && session.user.role !== "editor") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { clientIdCode } = await params;

  const body = await req.json().catch(() => ({}));

  // Link a client folder that already exists in Drive (made by hand): the hub stores it as the
  // client's root folder, so the step links to it and "Run" later only adds missing subfolders.
  if (typeof body.folderUrl === "string") {
    const folderId = driveFolderIdFrom(body.folderUrl);
    if (!folderId) return NextResponse.json({ error: "Paste a Google Drive folder link" }, { status: 400 });
    const [client] = await db.select({ clientName: aac.clientName }).from(aac).where(eq(aac.clientIdCode, clientIdCode)).limit(1);
    const name = client?.clientName ? `${clientIdCode} - ${client.clientName}` : clientIdCode;
    const [root] = await db
      .select({ id: driveFolders.id })
      .from(driveFolders)
      .where(and(eq(driveFolders.clientIdCode, clientIdCode), eq(driveFolders.folderType, "client")))
      .limit(1);
    // Same path as createClientDriveFolders' root (the client code), so a later "Run" reuses it.
    if (root) await db.update(driveFolders).set({ driveFolderId: folderId, name, path: clientIdCode }).where(eq(driveFolders.id, root.id));
    else await db.insert(driveFolders).values({ clientIdCode, driveFolderId: folderId, folderType: "client", path: clientIdCode, name });
    const driveFolderUrl = `https://drive.google.com/drive/folders/${folderId}`;
    const who = session.user.email ?? session.user.name ?? "unknown";
    const done = { status: "completed", completedAt: new Date(), completedBy: who, metadata: { driveFolderUrl, linkedManually: true }, updatedAt: new Date() };
    await db
      .insert(clientOnboardingSteps)
      .values({ clientIdCode, stepKey: "drive_folders", ...done })
      .onConflictDoUpdate({ target: [clientOnboardingSteps.clientIdCode, clientOnboardingSteps.stepKey], set: done });
    await syncGanttOnStepComplete(clientIdCode, "drive_folders");

    // Record the subfolders already inside it (same "{CODE} - {name}" names as the tree),
    // so Access Checklist / contract steps find "03 - Onboarding & Access" and a later
    // "Run" only adds what is missing. Linking still counts if Drive can't be read yet.
    let adopted = 0;
    let warning: string | undefined;
    try {
      adopted = (await createClientDriveFolders(clientIdCode, folderId, client?.clientName ?? undefined, undefined, { adoptOnly: true })).adopted;
      await db
        .update(clientOnboardingSteps)
        .set({ metadata: { driveFolderUrl, linkedManually: true, foldersAdopted: adopted } })
        .where(and(eq(clientOnboardingSteps.clientIdCode, clientIdCode), eq(clientOnboardingSteps.stepKey, "drive_folders")));
    } catch (err) {
      warning = getErrorMessage(err);
    }
    return NextResponse.json({ success: true, status: "completed", driveFolderUrl, adopted, warning });
  }

  // Manual complete toggle (for already-onboarded clients)
  if (body.manualComplete) {
    const [existing] = await db
      .select({ status: clientOnboardingSteps.status })
      .from(clientOnboardingSteps)
      .where(and(eq(clientOnboardingSteps.clientIdCode, clientIdCode), eq(clientOnboardingSteps.stepKey, "drive_folders")))
      .limit(1);
    if (existing?.status === "completed") {
      await db.update(clientOnboardingSteps)
        .set({ status: "pending", completedAt: null, completedBy: null, updatedAt: new Date() })
        .where(and(eq(clientOnboardingSteps.clientIdCode, clientIdCode), eq(clientOnboardingSteps.stepKey, "drive_folders")));
      return NextResponse.json({ success: true, status: "pending" });
    }
    await db.insert(clientOnboardingSteps)
      .values({ clientIdCode, stepKey: "drive_folders", status: "completed", completedAt: new Date(), completedBy: session.user.email ?? session.user.name ?? "unknown", metadata: { manualComplete: true } })
      .onConflictDoUpdate({
        target: [clientOnboardingSteps.clientIdCode, clientOnboardingSteps.stepKey],
        set: { status: "completed", completedAt: new Date(), completedBy: session.user.email ?? session.user.name ?? "unknown", updatedAt: new Date() },
      });
    await syncGanttOnStepComplete(clientIdCode, "drive_folders");
    return NextResponse.json({ success: true, status: "completed" });
  }

  // Look up client name + status: name drives folder naming, status drives placement
  const [client] = await db
    .select({ clientName: aac.clientName, clientStatus: aac.clientStatus })
    .from(aac)
    .where(eq(aac.clientIdCode, clientIdCode))
    .limit(1);
  const clientName = client?.clientName ?? undefined;
  const rootParent = resolveClientFolderParent(client?.clientStatus);

  // Mark step as in_progress
  await db
    .insert(clientOnboardingSteps)
    .values({
      clientIdCode,
      stepKey: "drive_folders",
      status: "in_progress",
    })
    .onConflictDoUpdate({
      target: [clientOnboardingSteps.clientIdCode, clientOnboardingSteps.stepKey],
      set: { status: "in_progress", updatedAt: new Date() },
    });

  try {
    const onlyTopLevel = Array.isArray(body.onlyTopLevel)
      ? (body.onlyTopLevel as unknown[]).filter((x): x is string => typeof x === "string")
      : undefined;
    const result = await createClientDriveFolders(clientIdCode, rootParent, clientName, onlyTopLevel);

    // Resolve root client folder URL for the completed-step link
    const [rootFolder] = await db
      .select({ driveFolderId: driveFolders.driveFolderId })
      .from(driveFolders)
      .where(and(eq(driveFolders.clientIdCode, clientIdCode), eq(driveFolders.folderType, "client")))
      .limit(1);
    const driveFolderUrl = rootFolder?.driveFolderId
      ? `https://drive.google.com/drive/folders/${rootFolder.driveFolderId}`
      : null;

    // Mark completed
    await db
      .update(clientOnboardingSteps)
      .set({
        status: "completed",
        completedAt: new Date(),
        completedBy: session.user.email ?? session.user.name ?? "unknown",
        metadata: {
          foldersCreated: result.created.length,
          foldersSkipped: result.skipped,
          driveFolderUrl,
          folders: result.created.map((f) => ({
            name: f.name,
            type: f.type,
            path: f.path,
          })),
        },
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(clientOnboardingSteps.clientIdCode, clientIdCode),
          eq(clientOnboardingSteps.stepKey, "drive_folders")
        )
      );

    await syncGanttOnStepComplete(clientIdCode, "drive_folders");
    return NextResponse.json({
      success: true,
      created: result.created.length,
      skipped: result.skipped,
    });
  } catch (err) {
    const message = getErrorMessage(err);
    console.error(`Drive folder creation failed for ${clientIdCode}:`, message);

    // Mark failed
    await db
      .update(clientOnboardingSteps)
      .set({
        status: "failed",
        metadata: { error: message },
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(clientOnboardingSteps.clientIdCode, clientIdCode),
          eq(clientOnboardingSteps.stepKey, "drive_folders")
        )
      );

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
