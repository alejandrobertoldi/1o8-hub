export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { NEW_BUSINESS_FORBIDDEN as FORBIDDEN, newBusinessSession } from "@/lib/new-business/auth";
import { addQuestion } from "@/lib/new-business/quote-questions-server";

type Ctx = { params: Promise<{ id: string }> };

/** POST { text, by?, at? } — logs a customer question on this quote by hand (copied from Quotient). */
export async function POST(req: NextRequest, { params }: Ctx) {
  const session = await newBusinessSession();
  if (!session) return NextResponse.json(FORBIDDEN, { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = (await req.json().catch(() => null)) as { text?: unknown; by?: unknown; at?: unknown } | null;
  const text = typeof b?.text === "string" ? b.text.trim() : "";
  if (!text) return NextResponse.json({ error: "Paste the question" }, { status: 400 });
  if (text.length > 5000) return NextResponse.json({ error: "That question is too long" }, { status: 400 });
  const by = typeof b?.by === "string" && b.by.trim() ? b.by.trim().slice(0, 200) : null;
  const at = typeof b?.at === "string" && /^\d{4}-\d{2}-\d{2}/.test(b.at) && !Number.isNaN(Date.parse(b.at)) ? new Date(b.at) : new Date();
  const eventId = await addQuestion(id, { by, text, at }, session.user.id);
  return eventId ? NextResponse.json({ id: eventId }) : NextResponse.json({ error: "Quote not found" }, { status: 404 });
}
