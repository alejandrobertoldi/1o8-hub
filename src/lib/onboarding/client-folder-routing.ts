// ═══════════════════════════════════════════════════════════════
// Client Drive folder routing — single source of truth for which
// parent folder a client's root folder lives in, based on status.
// Used by BOTH folder creation (onboarding step) and folder movement
// (status-change handlers) so the two can never disagree.
// ═══════════════════════════════════════════════════════════════

// All three live in the 1o8 Team Drive, under "Current Clients".

/** Active clients: "Current Clients / 2026 Clients / 01 - Active Clients". */
export const ACTIVE_CLIENTS_FOLDER_ID = "1Uvg-UqvVUUHol2RHgv55zdnBpTThd3Qw";
/** Prospect clients: "Current Clients / New Business". */
export const PROSPECT_CLIENTS_FOLDER_ID = "1095llhOqHGa5FWdkAhDdB7EVjigVfwzz";
/** Inactive clients: "Current Clients / 2026 Clients / 02 - Inactive Clients". */
export const INACTIVE_CLIENTS_FOLDER_ID = "1oDlmVj3IN_JfqBwBd_w5TmgTGhXcNAwa";

/**
 * Resolve the Drive parent folder a client's ROOT folder should live in.
 *
 * - "Prospect" → Prospect folder
 * - "Inactive" → Inactive folder
 * - "Active" and any other / blank / null value → Active folder
 *
 * Comparison is case-sensitive, matching the exact status strings used in
 * the app ("Prospect", "Active", "Inactive").
 *
 * @param status         The client's status (aac.client_status).
 * @param activeFolderId Where active clients go (defaults to ACTIVE_CLIENTS_FOLDER_ID).
 */
export function resolveClientFolderParent(
  status: string | null | undefined,
  activeFolderId: string = ACTIVE_CLIENTS_FOLDER_ID
): string {
  switch (status) {
    case "Prospect":
      return PROSPECT_CLIENTS_FOLDER_ID;
    case "Inactive":
      return INACTIVE_CLIENTS_FOLDER_ID;
    default:
      return activeFolderId;
  }
}
