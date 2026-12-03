import { google } from "googleapis";
import { googleServiceAccount } from "@/lib/google-service-account";
import type { FolderNode } from "./folder-tree";
import { DRIVE_STRUCTURE_FIRST_ROW, DRIVE_STRUCTURE_TAB, folderPreviewFromRows, folderTreeFromRows } from "./sheet-folder-tree";

/**
 * Reads the folder tree from the AAC sheet's "Drive Structure (Proposed)" tab
 * (AAC_SPREADSHEET_ID, as the hub's service account). Null when the sheet
 * isn't configured, can't be read or lists no folders: callers fall back.
 * Uses the real sheet even locally (it is only read).
 */
export async function folderTreeFromSheet(): Promise<FolderNode[] | null> {
  const rows = await readStructureRows();
  if (!rows) return null;
  const tree = folderTreeFromRows(rows);
  return tree.length ? tree : null;
}

/** The tab as the New Client form previews it (every row, included or not). */
export async function folderPreviewFromSheet() {
  const rows = await readStructureRows();
  return rows ? folderPreviewFromRows(rows) : null;
}

async function readStructureRows(): Promise<string[][] | null> {
  const spreadsheetId = process.env.AAC_SPREADSHEET_ID;
  const sa = googleServiceAccount();
  if (!spreadsheetId || !sa) return null;
  try {
    const auth = new google.auth.JWT({
      email: sa.client_email,
      key: sa.private_key,
      scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
    });
    const res = await google.sheets({ version: "v4", auth }).spreadsheets.values.get({
      spreadsheetId,
      range: `'${DRIVE_STRUCTURE_TAB}'!A${DRIVE_STRUCTURE_FIRST_ROW}:D`,
    });
    return (res.data.values ?? []) as string[][];
  } catch (err) {
    console.error("[drive-folders] could not read the Drive Structure tab:", err);
    return null;
  }
}
