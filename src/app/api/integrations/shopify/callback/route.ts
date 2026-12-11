import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { hasAdminPowers } from "@/lib/roles";
import { db } from "@/lib/db";
import { aac } from "@/lib/db/schema";
import { SHOPIFY_STATE_COOKIE, connectShopify, normalizeShop, shopifyApp, verifyShopifyHmac } from "@/lib/kpi/shopify";

/** GET — Shopify's OAuth redirect: verify, store the store's token, back to the client's profile. */
export async function GET(req: NextRequest) {
  const session = await getAuthSession();
  if (!session || !hasAdminPowers(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const params = req.nextUrl.searchParams;
  const shop = normalizeShop(params.get("shop"));
  const code = params.get("code");
  const state = params.get("state");
  // `reason` is a short, secret-free code shown to the admin so a failed connect says why.
  const fail = (why: string, reason: string) => {
    console.error("[shopify] connect failed:", shop, why);
    const back = new URL("/publish?tab=kpis", req.nextUrl.origin);
    back.searchParams.set("shopify", "failed");
    back.searchParams.set("reason", reason);
    return NextResponse.redirect(back);
  };
  if (!shop || !code || !state) return fail("missing shop/code/state", "missing_params");
  if (state !== req.cookies.get(SHOPIFY_STATE_COOKIE)?.value) return fail("state mismatch", "expired");
  const app = await shopifyApp(shop);
  if (!app) return fail("no app", "no_app");
  if (!verifyShopifyHmac(params, app.clientSecret)) return fail("bad hmac", "bad_secret");
  try {
    await connectShopify(shop, code, session.user.id);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = /HTTP (\d{3})/.exec(msg)?.[1];
    return fail(msg, status ? `token_${status}` : "token");
  }
  // Back to the client whose profile names this store, else the KPIs tab.
  const clients = await db.select({ code: aac.clientIdCode, raw: aac.rawData }).from(aac);
  const owner = clients.find((c) => normalizeShop(((c.raw ?? {}) as Record<string, string>).ShopifyStore) === shop);
  const back = new URL(owner ? `/clients/${owner.code}` : "/publish?tab=kpis", req.nextUrl.origin);
  back.searchParams.set("shopify", "connected");
  const res = NextResponse.redirect(back);
  res.cookies.delete(SHOPIFY_STATE_COOKIE);
  return res;
}
