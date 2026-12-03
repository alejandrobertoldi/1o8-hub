import type { FolderNode } from "./folder-tree";

/**
 * Client folder tree from the AAC sheet's "Drive Structure (Proposed)" tab —
 * the same tab the team's "Drive Tools → Create Folders" Apps Script reads.
 * Rows from 8 down: A = Level 1, B = Level 2, C = Level 3, D = Include.
 * Only "Yes" rows count; the "[Root]" row is skipped (the root is always made).
 * Pure, so it can be tested; the read lives in sheet-folder-tree.server.ts.
 */
export const DRIVE_STRUCTURE_TAB = "Drive Structure (Proposed)";
export const DRIVE_STRUCTURE_FIRST_ROW = 8;
const ROOT_MARKER = "[Root]";

/** "03 🗂️ Client Resources" → "client_resources" (the order number is left out). */
const slug = (s: string) =>
  s
    .replace(/^\d+\s*[-–]?\s*/, "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

/** Builds the tree from the tab's rows (row 8 onward, columns A–D). */
export function folderTreeFromRows(rows: string[][]): FolderNode[] {
  const tree: FolderNode[] = [];
  const child = (list: FolderNode[], name: string, parentType: string) => {
    let node = list.find((n) => n.name === name);
    if (!node) {
      node = { name, type: parentType ? `${parentType}_${slug(name)}` : slug(name) };
      list.push(node);
    }
    return node;
  };
  for (const r of rows) {
    const [l1, l2, l3, include] = [0, 1, 2, 3].map((i) => String(r[i] ?? "").trim());
    if (!l1 || l1 === ROOT_MARKER || include.toLowerCase() !== "yes") continue;
    const n1 = child(tree, l1, "");
    if (!l2) continue;
    const n2 = child((n1.children ??= []), l2, n1.type);
    if (!l3) continue;
    child((n2.children ??= []), l3, n2.type);
  }
  return tree;
}

/** One Level 1 folder as the New Client form previews it: its subfolders and whether the tab includes each. */
export type FolderPreview = { name: string; include: boolean; children: { path: string; include: boolean }[] };

/** Every Level 1 folder in the tab, with each row under it marked Include yes / no. */
export function folderPreviewFromRows(rows: string[][]): FolderPreview[] {
  const out: FolderPreview[] = [];
  for (const r of rows) {
    const [l1, l2, l3, include] = [0, 1, 2, 3].map((i) => String(r[i] ?? "").trim());
    if (!l1 || l1 === ROOT_MARKER) continue;
    const yes = include.toLowerCase() === "yes";
    let g = out.find((x) => x.name === l1);
    if (!g) out.push((g = { name: l1, include: false, children: [] }));
    g.include ||= yes;
    const path = [l2, l3].filter(Boolean).join(" / ");
    if (path) g.children.push({ path, include: yes });
  }
  return out;
}
