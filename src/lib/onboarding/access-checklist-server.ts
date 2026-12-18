import { and, eq, ilike } from "drizzle-orm";
import { db } from "@/lib/db";
import { aac, driveFolders } from "@/lib/db/schema";
import { driveClient } from "@/lib/drive-client";
import { accessChecklistTitle, buildAccessChecklistDocHtml, isAccessChecklistName } from "./access-checklist";

export const docUrl = (id: string) => `https://docs.google.com/document/d/${id}/edit`;
export const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;

/** A client's Drive folder whose name contains `namePart` (e.g. "Onboarding & Access"), from drive_folders. */
export async function clientFolderLike(clientIdCode: string, namePart: string): Promise<string | null> {
  const [row] = await db
    .select({ id: driveFolders.driveFolderId })
    .from(driveFolders)
    .where(and(eq(driveFolders.clientIdCode, clientIdCode), ilike(driveFolders.name, `%${namePart}%`)))
    .limit(1);
  return row?.id ?? null;
}

async function clientRootFolder(clientIdCode: string): Promise<string | null> {
  const [row] = await db
    .select({ id: driveFolders.driveFolderId })
    .from(driveFolders)
    .where(and(eq(driveFolders.clientIdCode, clientIdCode), eq(driveFolders.folderType, "client")))
    .limit(1);
  return row?.id ?? null;
}

/** Where the checklist goes: "03 - Onboarding & Access", else the client's root folder. */
export async function accessChecklistFolder(clientIdCode: string): Promise<string | null> {
  return (await clientFolderLike(clientIdCode, "Onboarding & Access")) ?? (await clientRootFolder(clientIdCode));
}

/**
 * The client's access checklist doc: an existing one in its folder (the team
 * made several by hand), else a new one built from the hub's checklist.
 */
export async function ensureAccessChecklist(clientIdCode: string): Promise<{ docId: string; url: string; name: string; created: boolean }> {
  const folderId = await accessChecklistFolder(clientIdCode);
  if (!folderId) throw new Error("Create the client's Drive folders first (step \"Create Drive Folders\").");

  const listed = await driveClient.listFiles(`'${folderId}' in parents and mimeType = 'application/vnd.google-apps.document'`);
  const existing = (listed.files ?? []).find((f) => isAccessChecklistName(f.name));
  if (existing) return { docId: existing.id, url: docUrl(existing.id), name: existing.name, created: false };

  const [client] = await db.select({ name: aac.clientName, rawData: aac.rawData }).from(aac).where(eq(aac.clientIdCode, clientIdCode)).limit(1);
  const clientName = client?.name || clientIdCode;
  const rawData = (client?.rawData ?? {}) as Record<string, unknown>;
  const doc = await driveClient.createGoogleDocFromHtml(accessChecklistTitle(clientName), folderId, buildAccessChecklistDocHtml(clientName, rawData));
  return { docId: doc.id, url: docUrl(doc.id), name: doc.name, created: true };
}

/** Files in the client's "Contracts & SOWs" folder (the signed contract should be there). */
export async function contractFolderFiles(clientIdCode: string): Promise<{ folderId: string | null; files: string[] }> {
  const folderId = await clientFolderLike(clientIdCode, "Contracts");
  if (!folderId) return { folderId: null, files: [] };
  const listed = await driveClient.listFiles(`'${folderId}' in parents and mimeType != 'application/vnd.google-apps.folder'`);
  return { folderId, files: (listed.files ?? []).map((f) => f.name) };
}
