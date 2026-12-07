export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { NEW_BUSINESS_FORBIDDEN as FORBIDDEN, newBusinessSession } from "@/lib/new-business/auth";
import { listActivity } from "@/lib/new-business/server";

type Ctx = { params: Promise<{ id: string }> };

/** GET — the deal's log (created, stage moves with their note, edits), newest first. */
export async function GET(_req: NextRequest, { params }: Ctx) {
  if (!(await newBusinessSession())) return NextResponse.json(FORBIDDEN, { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ activity: await listActivity(id) });
}
