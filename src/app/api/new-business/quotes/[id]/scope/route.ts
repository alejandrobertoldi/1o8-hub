export const runtime = "nodejs";
export const maxDuration = 120;

import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { newBusinessQuotes } from "@/lib/db/schema";
import { NEW_BUSINESS_FORBIDDEN as FORBIDDEN, newBusinessSession } from "@/lib/new-business/auth";
import { webhookQuoteText } from "@/lib/new-business/quote-scope";
import { readQuoteScope, ScopeReadError } from "@/lib/new-business/quote-scope-server";

type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/i;
const MAX_PDF = 15 * 1024 * 1024;

/**
 * POST — Claude reads the quote's scope. Send multipart with `file` (the
 * quote PDF from Quotient), or JSON { text } (the quote page pasted), or
 * JSON { fromWebhook: true } (the items Quotient's webhook sent).
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  const session = await newBusinessSession();
  if (!session) return NextResponse.json(FORBIDDEN, { status: 403 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const actor = { email: session.user.email ?? null, name: session.user.name ?? null };
  try {
    if (req.headers.get("content-type")?.includes("multipart/form-data")) {
      const file = (await req.formData()).get("file");
      if (!(file instanceof File)) return NextResponse.json({ error: "Attach the quote PDF" }, { status: 400 });
      if (file.type !== "application/pdf") return NextResponse.json({ error: "Only PDF files" }, { status: 400 });
      if (file.size > MAX_PDF) return NextResponse.json({ error: "PDF is over 15 MB" }, { status: 400 });
      const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
      return NextResponse.json(await readQuoteScope(id, { kind: "pdf", base64 }, actor));
    }
    const body = (await req.json().catch(() => null)) as { text?: unknown; fromWebhook?: unknown } | null;
    if (body?.fromWebhook === true) {
      const [q] = await db.select({ raw: newBusinessQuotes.raw }).from(newBusinessQuotes).where(eq(newBusinessQuotes.id, id)).limit(1);
      const text = webhookQuoteText(q?.raw);
      if (!text) return NextResponse.json({ error: "Quotient's webhook sent no items for this quote. Paste the quote or upload its PDF." }, { status: 400 });
      return NextResponse.json(await readQuoteScope(id, { kind: "text", text, from: "webhook" }, actor));
    }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 40) return NextResponse.json({ error: "Paste the quote's text (its full page)" }, { status: 400 });
    if (text.length > 200_000) return NextResponse.json({ error: "That text is too long" }, { status: 400 });
    return NextResponse.json(await readQuoteScope(id, { kind: "text", text, from: "paste" }, actor));
  } catch (e) {
    if (e instanceof ScopeReadError) return NextResponse.json({ error: e.message }, { status: 422 });
    throw e;
  }
}
