export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import {
  NEW_BUSINESS_FORBIDDEN as FORBIDDEN,
  newBusinessSession,
} from "@/lib/new-business/auth";
import { ignoreQuote, linkQuote } from "@/lib/new-business/quotes-server";

type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/i;

/** PATCH { dealId: string | null } links or unlinks a quote; { ignored: boolean } sets it aside. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  if (!(await newBusinessSession()))
    return NextResponse.json(FORBIDDEN, { status: 403 });
  const { id } = await params;
  if (!UUID.test(id))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as {
    dealId?: unknown;
    ignored?: unknown;
  } | null;
  let row;
  if (body && "dealId" in body) {
    if (
      body.dealId !== null &&
      (typeof body.dealId !== "string" || !UUID.test(body.dealId))
    )
      return NextResponse.json({ error: "Bad deal" }, { status: 400 });
    row = await linkQuote(id, body.dealId as string | null);
  } else if (typeof body?.ignored === "boolean")
    row = await ignoreQuote(id, body.ignored);
  else
    return NextResponse.json(
      { error: "Send dealId or ignored" },
      { status: 400 },
    );
  return row
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "Not found" }, { status: 404 });
}
