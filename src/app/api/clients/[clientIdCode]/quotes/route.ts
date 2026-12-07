export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { isEditorOrAbove, isHubStaff } from "@/lib/roles";
import { quoteNumberOf } from "@/lib/new-business/quotient";
import { clientExists, clientQuotes, linkQuoteToClient, quoteByNumber } from "@/lib/new-business/quotes-server";

type Ctx = { params: Promise<{ clientIdCode: string }> };

async function role() {
  const s = await getAuthSession();
  return (s?.user as { role?: string } | undefined)?.role;
}

/** GET — the client's Quotient quotes (linked to it, or to its won deal), current scope marked. */
export async function GET(_req: NextRequest, { params }: Ctx) {
  if (!isHubStaff(await role())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { clientIdCode } = await params;
  try {
    return NextResponse.json({ quotes: await clientQuotes(clientIdCode) });
  } catch (err) {
    console.error("[clients] quotes", err);
    return NextResponse.json({ quotes: [] });
  }
}

/** POST { quoteNumber } links a Quotient quote to this client; DELETE { quoteId } unlinks it. Editors and up. */
export async function POST(req: NextRequest, { params }: Ctx) {
  if (!isEditorOrAbove(await role())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { clientIdCode } = await params;
  if (!(await clientExists(clientIdCode))) return NextResponse.json({ error: "Unknown client" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { quoteNumber?: unknown } | null;
  const number = quoteNumberOf(body?.quoteNumber);
  if (!number) return NextResponse.json({ error: "Type the Quotient quote number, e.g. 554" }, { status: 400 });
  const q = await quoteByNumber(number);
  if (!q) return NextResponse.json({ error: `Quote #${number} isn't in the hub yet. Import Quotient's quotes in New Business first.` }, { status: 404 });
  await linkQuoteToClient(q.id, clientIdCode);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  if (!isEditorOrAbove(await role())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { clientIdCode } = await params;
  const body = (await req.json().catch(() => null)) as { quoteId?: unknown } | null;
  const id = typeof body?.quoteId === "string" ? body.quoteId : "";
  const quotes = await clientQuotes(clientIdCode);
  const q = quotes.find((x) => x.id === id && x.via === "client");
  if (!q) return NextResponse.json({ error: "That quote isn't linked to this client" }, { status: 404 });
  await linkQuoteToClient(q.id, null);
  return NextResponse.json({ ok: true });
}
