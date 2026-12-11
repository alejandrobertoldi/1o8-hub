export const runtime = "nodejs";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { NEW_BUSINESS_FORBIDDEN as FORBIDDEN, newBusinessSession } from "@/lib/new-business/auth";
import { conceptKey, normalizeSplits, SPLIT_TOLERANCE, splitsTotal } from "@/lib/new-business/quote-scope";
import { scopeRuleRows, setScopeRule } from "@/lib/new-business/quotes-server";

/** GET — every fee concept read from a quote, with its split across service lines. */
export async function GET() {
  if (!(await newBusinessSession())) return NextResponse.json(FORBIDDEN, { status: 403 });
  return NextResponse.json({ rules: await scopeRuleRows() });
}

/** PUT { label, splits: { [service]: pct } | null } — sets (or removes) a concept's split and recomputes the deals. */
export async function PUT(req: NextRequest) {
  const session = await newBusinessSession();
  if (!session) return NextResponse.json(FORBIDDEN, { status: 403 });
  const body = (await req.json().catch(() => null)) as { label?: unknown; splits?: unknown } | null;
  const label = typeof body?.label === "string" ? body.label.trim() : "";
  const key = conceptKey(label);
  if (!key || label.length > 255) return NextResponse.json({ error: "label is required" }, { status: 400 });
  let splits = null;
  if (body?.splits !== null) {
    if (!body?.splits || typeof body.splits !== "object") return NextResponse.json({ error: "splits is required" }, { status: 400 });
    const sum = splitsTotal(body.splits as Record<string, unknown>);
    if (Math.abs(sum - 100) > SPLIT_TOLERANCE) {
      return NextResponse.json({ error: `The shares must add up to 100% (they add up to ${Math.round(sum * 100) / 100}%)` }, { status: 400 });
    }
    splits = normalizeSplits(body.splits as Record<string, number>);
    if (!splits) return NextResponse.json({ error: "Give at least one service line a share" }, { status: 400 });
  }
  const r = await setScopeRule(key, label, splits, session.user.id);
  return NextResponse.json({ ok: true, dealsUpdated: r.updated });
}
