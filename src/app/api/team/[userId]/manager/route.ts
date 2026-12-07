export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { hasAdminPowers, isHubStaff } from "@/lib/roles";
import { ManagerError, managerOf, setManager } from "@/lib/team/manager";

type Ctx = { params: Promise<{ userId: string }> };
const UUID = /^[0-9a-f-]{36}$/i;

/** GET — who this person reports to (org chart). */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const session = await getAuthSession();
  if (!session || !isHubStaff(session.user.role)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { userId } = await params;
  if (!UUID.test(userId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ manager: await managerOf(userId), canEdit: hasAdminPowers(session.user.role) });
}

/** PUT { managerId } — admins set who this person reports to; their org chart seat moves under the manager's. */
export async function PUT(req: NextRequest, { params }: Ctx) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminPowers(session.user.role)) return NextResponse.json({ error: "Only admins can change the org chart" }, { status: 403 });
  const { userId } = await params;
  const body = (await req.json().catch(() => null)) as { managerId?: unknown } | null;
  const managerId = body?.managerId;
  if (!UUID.test(userId) || typeof managerId !== "string" || !UUID.test(managerId))
    return NextResponse.json({ error: "managerId is required" }, { status: 400 });
  try {
    await setManager(userId, managerId);
  } catch (e) {
    if (e instanceof ManagerError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  return NextResponse.json({ manager: await managerOf(userId) });
}
