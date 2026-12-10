export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { NEW_BUSINESS_FORBIDDEN as FORBIDDEN, newBusinessSession } from "@/lib/new-business/auth";
import { setQuestionHandled } from "@/lib/new-business/quote-questions-server";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH { handled: boolean } — marks a customer question answered (or open again). */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const session = await newBusinessSession();
  if (!session) return NextResponse.json(FORBIDDEN, { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { handled?: unknown } | null;
  if (typeof body?.handled !== "boolean") return NextResponse.json({ error: "Send handled" }, { status: 400 });
  return (await setQuestionHandled(id, body.handled, session.user.id))
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "Not found" }, { status: 404 });
}
