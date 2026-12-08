export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import {
  NEW_BUSINESS_FORBIDDEN as FORBIDDEN,
  newBusinessSession,
} from "@/lib/new-business/auth";
import { clientExists, createDealFromQuote, ignoreQuote, linkQuote, linkQuoteToClient } from "@/lib/new-business/quotes-server";

type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/i;

/** PATCH { createDeal: true } makes a deal from the quote and links it; { dealId: string | null } links or unlinks a quote; { clientIdCode: string | null } files it under an existing client; { ignored: boolean } sets it aside. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const session = await newBusinessSession();
  if (!session) return NextResponse.json(FORBIDDEN, { status: 403 });
  const { id } = await params;
  if (!UUID.test(id))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as {
    dealId?: unknown;
    clientIdCode?: unknown;
    ignored?: unknown;
    createDeal?: unknown;
  } | null;
  let row;
  if (body?.createDeal === true) {
    const r = await createDealFromQuote(id, session.user.id);
    return r ? NextResponse.json({ ok: true, ...r }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (body && "dealId" in body) {
    if (
      body.dealId !== null &&
      (typeof body.dealId !== "string" || !UUID.test(body.dealId))
    )
      return NextResponse.json({ error: "Bad deal" }, { status: 400 });
    row = await linkQuote(id, body.dealId as string | null);
  } else if (body && "clientIdCode" in body) {
    const code = body.clientIdCode;
    if (code !== null && (typeof code !== "string" || !(await clientExists(code))))
      return NextResponse.json({ error: "Unknown client" }, { status: 400 });
    row = await linkQuoteToClient(id, code as string | null);
  } else if (typeof body?.ignored === "boolean")
    row = await ignoreQuote(id, body.ignored);
  else
    return NextResponse.json(
      { error: "Send dealId, clientIdCode or ignored" },
      { status: 400 },
    );
  return row
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "Not found" }, { status: 404 });
}
