export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { NEW_BUSINESS_FORBIDDEN as FORBIDDEN, newBusinessSession } from "@/lib/new-business/auth";
import { askOwnerForQuote, askOwnerToFollowUp } from "@/lib/new-business/quote-questions-server";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST — emails the deal's owner and logs it. No body: link the deal's
 * Quotient quote (or move it back). { followUp: { quoteNumber, days } }:
 * follow up on a quote that has waited too long for an answer.
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  const session = await newBusinessSession();
  if (!session) return NextResponse.json(FORBIDDEN, { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const asker = { id: session.user.id, name: session.user.name ?? null, email: session.user.email ?? null };
  const body = (await req.json().catch(() => null)) as { followUp?: { quoteNumber?: unknown; days?: unknown } } | null;
  const f = body?.followUp;
  const r =
    f && typeof f.quoteNumber === "string" && /^\d{1,7}$/.test(f.quoteNumber) && typeof f.days === "number"
      ? await askOwnerToFollowUp(id, f.quoteNumber, Math.max(0, Math.round(f.days)), asker)
      : await askOwnerForQuote(id, asker);
  return r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: 400 });
}
