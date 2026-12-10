export const runtime = "nodejs";
export const maxDuration = 120;

import { timingSafeEqual } from "node:crypto";
import { after, NextRequest, NextResponse } from "next/server";
import { notifyQuestion } from "@/lib/new-business/quote-questions-server";
import { readScopeFromWebhook } from "@/lib/new-business/quote-scope-server";
import { recordQuotientWebhook } from "@/lib/new-business/quotes-server";
import type { QuotientPayload } from "@/lib/new-business/quotient";

type Ctx = { params: Promise<{ secret: string }> };

/** Quotient signs nothing, so the URL carries a long secret (QUOTIENT_WEBHOOK_SECRET). */
function authorized(got: string): boolean {
  const expected = process.env.QUOTIENT_WEBHOOK_SECRET ?? "";
  if (expected.length < 24 || got.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

/**
 * POST /api/webhooks/quotient/<secret> — Quotient's webhook (Account Settings
 * → Webhooks): quote sent, viewed, question, accepted, completed, declined.
 * Stores the quote and event and links it to a deal. Any 2xx counts as
 * delivered; Quotient retries a failure three times, then pauses every webhook.
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { secret } = await params;
  if (!authorized(secret))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const payload = (await req
    .json()
    .catch(() => null)) as QuotientPayload | null;
  if (!payload || typeof payload !== "object")
    return NextResponse.json({ error: "Expected JSON" }, { status: 400 });
  try {
    const r = await recordQuotientWebhook(payload);
    // Claude reads the quote's scope (fees per service line) once Quotient has its 200.
    if (r.ok && r.scopeQuoteId) {
      const id = r.scopeQuoteId;
      after(() => readScopeFromWebhook(id, payload));
    }
    if (r.ok && r.questionEventId) {
      const ev = r.questionEventId;
      after(() => notifyQuestion(ev));
    }
    // An event we can't use is still acknowledged, so it doesn't pause Quotient's webhooks.
    return NextResponse.json(r);
  } catch (err) {
    console.error("[quotient] webhook", err);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
