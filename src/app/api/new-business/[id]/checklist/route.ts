export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { NEW_BUSINESS_FORBIDDEN as FORBIDDEN, newBusinessSession } from "@/lib/new-business/auth";
import { MANUAL_CHECKLIST_KEYS, type ManualChecklistKey } from "@/lib/new-business";
import { setChecklistItem } from "@/lib/new-business/server";

type Ctx = { params: Promise<{ id: string }> };

/** POST { key, done } — ticks or unticks a hand-ticked close checklist item; returns the checklist. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const session = await newBusinessSession();
  if (!session) return NextResponse.json(FORBIDDEN, { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { key?: unknown; done?: unknown } | null;
  const key = body?.key;
  if (typeof key !== "string" || !(MANUAL_CHECKLIST_KEYS as readonly string[]).includes(key) || typeof body?.done !== "boolean")
    return NextResponse.json({ error: "key and done are required" }, { status: 400 });
  const checklist = await setChecklistItem(id, key as ManualChecklistKey, body.done, session.user.id ?? null);
  return checklist
    ? NextResponse.json({ checklist })
    : NextResponse.json({ error: "Not found" }, { status: 404 });
}
