import { hasAdminPowers } from "@/lib/roles";
/* eslint-disable react-doctor/async-parallel */
/* eslint-disable react-doctor/js-index-maps */
/* eslint-disable react-doctor/server-sequential-independent-await */
/* eslint-disable react-doctor/js-set-map-lookups */
/* eslint-disable react-doctor/async-await-in-loop */
import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { db } from "@/lib/db";
import { aac, clientOnboardingSteps, clientGanttTasks } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { asanaFetch, findAsanaTaskInProject, hasAsanaToken } from "@/lib/onboarding/create-asana-project";
import { syncGanttOnStepComplete } from "@/lib/onboarding/sync-gantt";

// Extract an Asana GID from a raw GID or a pasted Asana URL.
// For both URL shapes (/0/<project>/<task>/f and /1/.../project/<p>/task/<t>) the target
// GID is the last digit run in the path; a raw GID alone is also the last run. We only
// match runs of 6+ digits so noise like ":0" or short paths can't false-positive.
function extractAsanaGid(input: string): string | null {
  const path = input.split(/[?#]/)[0];
  // Prefer explicit /project/<gid> or /task/<gid> segments (new URL format).
  // Falls back to last digit run for raw GIDs and old /0/<gid>/list URLs.
  const explicit = path.match(/\/(?:project|task)\/(\d{6,})/);
  if (explicit) return explicit[1];
  const matches = path.match(/\d{6,}/g);
  if (!matches?.length) return null;
  return matches[matches.length - 1];
}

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

  // Manual complete toggle (for already-onboarded clients)
  const body = await req.json().catch(() => ({}));
  if (body.manualComplete) {
    const [existing] = await db
      .select({ status: clientOnboardingSteps.status })
      .from(clientOnboardingSteps)
      .where(and(eq(clientOnboardingSteps.clientIdCode, clientIdCode), eq(clientOnboardingSteps.stepKey, "setup_asana")))
      .limit(1);
    if (existing?.status === "completed") {
      await db.update(clientOnboardingSteps)
        .set({ status: "pending", completedAt: null, completedBy: null, updatedAt: new Date() })
        .where(and(eq(clientOnboardingSteps.clientIdCode, clientIdCode), eq(clientOnboardingSteps.stepKey, "setup_asana")));
      return NextResponse.json({ success: true, status: "pending" });
    }
    await db.insert(clientOnboardingSteps)
      .values({ clientIdCode, stepKey: "setup_asana", status: "completed", completedAt: new Date(), completedBy: session.user.email ?? session.user.name ?? "unknown", metadata: { manualComplete: true } })
      .onConflictDoUpdate({
        target: [clientOnboardingSteps.clientIdCode, clientOnboardingSteps.stepKey],
        set: { status: "completed", completedAt: new Date(), completedBy: session.user.email ?? session.user.name ?? "unknown", updatedAt: new Date() },
      });
    await syncGanttOnStepComplete(clientIdCode, "setup_asana");
    return NextResponse.json({ success: true, status: "completed" });
  }

  // Link an already-existing Asana project (instead of creating a new one)
  if (typeof body.linkExistingProjectGid === "string" && body.linkExistingProjectGid.trim()) {
    if (!hasAsanaToken()) {
      return NextResponse.json({ error: "ASANA_ACCESS_TOKEN not configured" }, { status: 500 });
    }
    const gid = extractAsanaGid(body.linkExistingProjectGid);
    if (!gid) {
      return NextResponse.json({ error: "Could not parse an Asana project GID from the input" }, { status: 400 });
    }
    let project: { name?: string; permalink_url?: string };
    try {
      const r = await asanaFetch(`/projects/${gid}?opt_fields=name,permalink_url`);
      project = r.data as { name?: string; permalink_url?: string };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load project from Asana";
      return NextResponse.json({ error: `Asana rejected the project GID: ${msg}` }, { status: 400 });
    }
    const completedBy = session.user.email ?? session.user.name ?? "unknown";
    const metadata = {
      projectGid: gid,
      projectName: project.name ?? null,
      projectUrl: project.permalink_url ?? `https://app.asana.com/0/${gid}/list`,
      linkedExisting: true,
    };
    await db
      .insert(clientOnboardingSteps)
      .values({ clientIdCode, stepKey: "setup_asana", status: "completed", completedAt: new Date(), completedBy, metadata })
      .onConflictDoUpdate({
        target: [clientOnboardingSteps.clientIdCode, clientOnboardingSteps.stepKey],
        set: { status: "completed", completedAt: new Date(), completedBy, metadata, updatedAt: new Date() },
      });
    await syncGanttOnStepComplete(clientIdCode, "setup_asana");
    await db.update(aac).set({ asanaProjectGid: gid }).where(eq(aac.clientIdCode, clientIdCode));

    // Best-effort: back-fill clientGanttTasks.asanaTaskGid by name-matching tasks in the linked project.
    try {
      const ganttRows = await db
        .select({ id: clientGanttTasks.id, section: clientGanttTasks.section, taskName: clientGanttTasks.taskName, subtaskTitle: clientGanttTasks.subtaskTitle })
        .from(clientGanttTasks)
        .where(eq(clientGanttTasks.clientIdCode, clientIdCode));
      for (const row of ganttRows) {
        if (row.section !== "Onboarding") continue;
        const probe = row.subtaskTitle?.trim() || row.taskName.trim();
        if (!probe) continue;
        const taskGid = await findAsanaTaskInProject(gid, probe).catch(() => null);
        if (taskGid) {
          await db.update(clientGanttTasks).set({ asanaTaskGid: taskGid, updatedAt: new Date() }).where(eq(clientGanttTasks.id, row.id));
        }
      }
    } catch (err) {
      console.error("[Asana] back-fill of gantt task GIDs failed:", err);
    }

    return NextResponse.json({ success: true, linked: true, projectUrl: metadata.projectUrl });
  }

  // The hub no longer builds the project: the Asana API can't copy the
  // template's rules, so the team duplicates "CNM - Client Name" in Asana and
  // links the copy (linkExistingProjectGid above).
  return NextResponse.json(
    { error: 'Duplicate the "CNM - Client Name" project in Asana, then link the new project with its URL.' },
    { status: 400 }
  );
}
