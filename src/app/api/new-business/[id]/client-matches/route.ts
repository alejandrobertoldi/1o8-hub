export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { aac } from "@/lib/db/schema";
import { NEW_BUSINESS_FORBIDDEN as FORBIDDEN, newBusinessSession } from "@/lib/new-business/auth";
import { clientPrefill, matchClients, type ClientRow } from "@/lib/new-business/client-setup";
import { listOpportunities } from "@/lib/new-business/server";

type Ctx = { params: Promise<{ id: string }> };

/** GET — clients this won deal may already be, and the New Client form's starting values. */
export async function GET(_req: Request, { params }: Ctx) {
  if (!(await newBusinessSession())) return NextResponse.json(FORBIDDEN, { status: 403 });
  const { id } = await params;
  const deal = (await listOpportunities()).find((o) => o.id === id);
  if (!deal) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const clients = (await db
    .select({ clientIdCode: aac.clientIdCode, clientName: aac.clientName, clientStatus: aac.clientStatus, rawData: aac.rawData })
    .from(aac)) as ClientRow[];
  return NextResponse.json({ matches: matchClients(deal, clients), prefill: clientPrefill(deal) });
}
