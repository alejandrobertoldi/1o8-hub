export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { NEW_BUSINESS_FORBIDDEN as FORBIDDEN, newBusinessSession } from "@/lib/new-business/auth";
import { openQuestions } from "@/lib/new-business/quote-questions-server";

/** GET — customer questions on quotes not marked answered yet. */
export async function GET() {
  if (!(await newBusinessSession())) return NextResponse.json(FORBIDDEN, { status: 403 });
  return NextResponse.json({ questions: await openQuestions() });
}
