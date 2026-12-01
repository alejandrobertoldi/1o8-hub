export const runtime = "nodejs";

import { NextResponse } from "next/server";
import {
  NEW_BUSINESS_FORBIDDEN as FORBIDDEN,
  newBusinessSession,
} from "@/lib/new-business/auth";
import { unlinkedQuotes } from "@/lib/new-business/quotes-server";

/** GET — Quotient quotes not linked to a deal yet ("Quotes to link"), and whether the webhook is set up. */
export async function GET() {
  if (!(await newBusinessSession()))
    return NextResponse.json(FORBIDDEN, { status: 403 });
  return NextResponse.json({
    quotes: await unlinkedQuotes(),
    webhookConfigured: !!process.env.QUOTIENT_WEBHOOK_SECRET,
  });
}
