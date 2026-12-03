export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { hasAdminPowers } from "@/lib/roles";
import { CLIENT_FOLDER_TREE } from "@/lib/onboarding/folder-tree";
import { folderPreviewFromSheet } from "@/lib/onboarding/sheet-folder-tree.server";

/**
 * GET — the client folder tree the New Client form previews: the AAC sheet's
 * "Drive Structure (Proposed)" tab, or the built-in tree when it can't be read.
 */
export async function GET() {
  const session = await getAuthSession();
  if (!session || (!hasAdminPowers(session.user.role) && session.user.role !== "editor")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const fromSheet = await folderPreviewFromSheet();
  if (fromSheet?.length) return NextResponse.json({ source: "sheet", folders: fromSheet });
  const flat = (nodes: typeof CLIENT_FOLDER_TREE, prefix = ""): string[] =>
    nodes.flatMap((n) => [prefix + n.name, ...flat(n.children ?? [], `${prefix}${n.name} / `)]);
  return NextResponse.json({
    source: "default",
    folders: CLIENT_FOLDER_TREE.map((n) => ({ name: n.name, include: true, children: flat(n.children ?? []).map((path) => ({ path, include: true })) })),
  });
}
