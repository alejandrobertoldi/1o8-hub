export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { NEW_BUSINESS_FORBIDDEN as FORBIDDEN, newBusinessSession } from "@/lib/new-business/auth";
import { askOwnerForQuote } from "@/lib/new-business/quote-questions-server";

type Ctx = { params: Promise<{ id: string }> };

/** POST — emails the deal's owner to link its Quotient quote (or move it back), and logs it. */
export async function POST(_req: NextRequest, { params }: Ctx) {
  const session = await newBusinessSession();
  if (!session) return NextResponse.json(FORBIDDEN, { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await askOwnerForQuote(id, { id: session.user.id, name: session.user.name ?? null, email: session.user.email ?? null });
  return r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: 400 });
}
