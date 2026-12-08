export const runtime = "nodejs";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import {
  NEW_BUSINESS_FORBIDDEN as FORBIDDEN,
  newBusinessSession,
} from "@/lib/new-business/auth";
import { importProspects } from "@/lib/new-business/import-server";
import { importQuotesExport } from "@/lib/new-business/quotes-server";

/**
 * POST { kind: "prospects" | "quotes", csv, apply? }
 * prospects: the Prospects tab of Aalap's tracker (1O8 rows).
 * quotes: Quotient's "Summary of Quotes" export, or its "Quotes with Price Items" export (told apart by its columns).
 * Without `apply` it is a dry run that changes nothing.
 */
export async function POST(req: NextRequest) {
  const session = await newBusinessSession();
  if (!session) return NextResponse.json(FORBIDDEN, { status: 403 });
  const body = (await req.json().catch(() => null)) as {
    kind?: unknown;
    csv?: unknown;
    apply?: unknown;
  } | null;
  if (typeof body?.csv !== "string" || !body.csv.trim())
    return NextResponse.json({ error: "Choose a CSV file" }, { status: 400 });
  if (body.csv.length > 5_000_000)
    return NextResponse.json(
      { error: "The file is too large" },
      { status: 400 },
    );
  const apply = body.apply === true;
  const result =
    body.kind === "prospects"
      ? await importProspects(body.csv, apply, session.user.id)
      : body.kind === "quotes"
        ? await importQuotesExport(body.csv, apply)
        : { error: "kind must be prospects or quotes" };
  if ("error" in result) return NextResponse.json(result, { status: 400 });
  return NextResponse.json({ ...result, applied: apply });
}
