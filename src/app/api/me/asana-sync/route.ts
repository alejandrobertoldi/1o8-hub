export const runtime = "nodejs";
export const maxDuration = 120;

import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { isHubStaff } from "@/lib/roles";
import { hasAsanaToken } from "@/lib/onboarding/create-asana-project";
import { claimManualSync, dbAsanaSyncDeps, recordSyncState, runAsanaSync } from "@/lib/my-dashboard/asana-sync";

/**
 * POST /api/me/asana-sync — any team member refreshes the Asana mirror from
 * My Dashboard. One run per hour across everyone (read-only towards Asana).
 */
export async function POST() {
  const session = await getAuthSession();
  if (!session?.user || !isHubStaff(session.user.role as string | undefined)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!hasAsanaToken()) return NextResponse.json({ error: "Asana is not connected" }, { status: 400 });
  const nextAt = await claimManualSync();
  if (nextAt) {
    return NextResponse.json({ error: "Asana was synced recently", nextAt: nextAt.toISOString() }, { status: 429 });
  }
  try {
    const r = await runAsanaSync(dbAsanaSyncDeps());
    await recordSyncState({ ok: true, open: r.open });
    return NextResponse.json(r);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await recordSyncState({ ok: false, error: message }).catch(() => {});
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
