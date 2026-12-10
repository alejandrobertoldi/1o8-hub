export const runtime = "nodejs";
export const maxDuration = 120;

// @ts-expect-error -- subpath has no bundled declaration (see brand-guidelines/extraction.ts).
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { NextRequest, NextResponse } from "next/server";
import { NEW_BUSINESS_FORBIDDEN as FORBIDDEN, newBusinessSession } from "@/lib/new-business/auth";
import { quoteNumberFromText } from "@/lib/new-business/quote-scope";
import { readQuoteScope, ScopeReadError } from "@/lib/new-business/quote-scope-server";
import { quoteByNumber } from "@/lib/new-business/quotes-server";

const MAX_PDF = 15 * 1024 * 1024;

/**
 * POST multipart `file` — a quote PDF downloaded from Quotient. Finds the
 * quote by the number printed on it and has Claude read its scope, so many
 * quotes can be read in one go without opening each deal.
 */
export async function POST(req: NextRequest) {
  const session = await newBusinessSession();
  if (!session) return NextResponse.json(FORBIDDEN, { status: 403 });
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Attach a quote PDF" }, { status: 400 });
  if (file.type !== "application/pdf") return NextResponse.json({ error: "Only PDF files" }, { status: 400 });
  if (file.size > MAX_PDF) return NextResponse.json({ error: "PDF is over 15 MB" }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  let text = "";
  try {
    text = ((await pdfParse(buf)) as { text: string }).text;
  } catch {
    return NextResponse.json({ error: "Couldn't read that PDF" }, { status: 400 });
  }
  const quoteNumber = quoteNumberFromText(text);
  if (!quoteNumber) return NextResponse.json({ error: "No quote number found on the PDF" }, { status: 400 });
  const q = await quoteByNumber(quoteNumber);
  if (!q) return NextResponse.json({ error: `Quote #${quoteNumber} isn't in the hub yet (import the Quotient export first)` }, { status: 404 });
  try {
    const r = await readQuoteScope(q.id, { kind: "pdf", base64: buf.toString("base64") }, { email: session.user.email ?? null, name: session.user.name ?? null });
    return NextResponse.json({ quoteNumber, linked: !!q.opportunityId, ...r });
  } catch (e) {
    if (e instanceof ScopeReadError) return NextResponse.json({ error: `#${quoteNumber}: ${e.message}` }, { status: 422 });
    throw e;
  }
}
