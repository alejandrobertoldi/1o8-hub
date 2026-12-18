// ═══════════════════════════════════════════════════════════════
// The client's "1O8 Access Checklist" Google Doc (SOP Phase 2.3), built
// from the same content the welcome email lists, in the layout of the
// checklists the team sends (Purpose, sections, Guides + support). Pure.
// ═══════════════════════════════════════════════════════════════

import { accessChecklistFor } from "./welcome-email";

export const accessChecklistTitle = (clientName: string) => `1O8 Access Checklist - ${clientName}`;

/** Drive file names the team has used for these docs ("Merkato Access Checklist", "1O8 Access Checklist - BE"…). */
export const isAccessChecklistName = (name: string) => /access\s*check\s*list/i.test(name);

const esc = (s: string) => s.replace(/&(?!amp;)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** `rawData` is the client's AAC row: only what its services need is asked for. */
export function buildAccessChecklistDocHtml(clientName: string, rawData?: Record<string, unknown>): string {
  const checklist = accessChecklistFor(rawData);
  const sections = checklist.sections.map(
    (g) => `<h2>${esc(g.section.toUpperCase())}</h2><ul>${g.items.map((i) => `<li>${i}</li>`).join("")}</ul>`,
  ).join("");
  const guides = checklist.guides.map((g) => `<li><a href="${g.url}">${esc(g.label)}</a></li>`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(accessChecklistTitle(clientName))}</title></head><body>
<h1>${esc(accessChecklistTitle(clientName))}</h1>
<h2>PURPOSE</h2>
<p>The purpose of this checklist is to gather all necessary information, access and assets needed in order for 1o8 to perform digital marketing services for ${esc(clientName)}. Please review this list and provide access or directions where applicable.</p>
${sections}
${guides ? `<h2>GUIDES + SUPPORT</h2><ul>${guides}</ul>` : ""}
<h2>DETAILS + INSTRUCTIONS</h2>
<p>If you run into issues or confusion regarding any of the above, please reach out to your point of contact, who will help with instructions, directions or a meeting to resolve it.</p>
</body></html>`;
}

/** Google Doc id from a docs.google.com / drive.google.com link, or a bare id. */
export function googleDocIdFrom(input: string): string | null {
  const s = input.trim();
  const m = s.match(/\/document\/d\/([A-Za-z0-9_-]{20,})/) ?? s.match(/\/file\/d\/([A-Za-z0-9_-]{20,})/) ?? s.match(/[?&]id=([A-Za-z0-9_-]{20,})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{20,}$/.test(s) ? s : null;
}
