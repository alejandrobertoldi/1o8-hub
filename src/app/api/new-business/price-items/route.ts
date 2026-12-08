export const runtime = "nodejs";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { NEW_BUSINESS_FORBIDDEN as FORBIDDEN, newBusinessSession } from "@/lib/new-business/auth";
import { SERVICES } from "@/lib/new-business";
import { NOT_A_SERVICE } from "@/lib/new-business/quote-items";
import { fillItemsFromWebhooks, priceItems, setItemService } from "@/lib/new-business/quotes-server";

/** GET — every Quotient price item seen in a quote, with its service line (chosen or guessed). */
export async function GET() {
  if (!(await newBusinessSession())) return NextResponse.json(FORBIDDEN, { status: 403 });
  await fillItemsFromWebhooks().catch((err) => console.error("[new-business] items from webhooks", err));
  return NextResponse.json({ items: await priceItems() });
}

/** PUT { key, service } — sets an item's service line ("none" = not a service; null = back to the guess) and recomputes the deals. */
export async function PUT(req: NextRequest) {
  const session = await newBusinessSession();
  if (!session) return NextResponse.json(FORBIDDEN, { status: 403 });
  const body = (await req.json().catch(() => null)) as { key?: unknown; service?: unknown } | null;
  const key = typeof body?.key === "string" ? body.key.trim().toLowerCase() : "";
  const service = body?.service === null ? null : typeof body?.service === "string" ? body.service : undefined;
  if (!key || key.length > 255) return NextResponse.json({ error: "key is required" }, { status: 400 });
  if (service === undefined || (service !== null && service !== NOT_A_SERVICE && !(SERVICES as readonly string[]).includes(service)))
    return NextResponse.json({ error: "Unknown service line" }, { status: 400 });
  const r = await setItemService(key, service, session.user.id);
  return NextResponse.json({ ok: true, dealsUpdated: r.updated });
}
