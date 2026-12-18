import { and, eq, gt, gte, inArray, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { aac, clientBrandGuidelines, clientBrandVoice, clientOnboardingSteps, driveFolders, kpiDaily } from "@/lib/db/schema";
import { clientsWithKlaviyo } from "@/lib/kpi/secrets";
import { INTERNAL_CLIENT_CODE } from "@/lib/my-dashboard/asana-map";
import { buildClientChecklist, type ClientChecklist } from "./checklist";
import { DONE_STATUSES } from "./steps";

/**
 * Clients with Google Ads spend in the last `days` days (code, upper case →
 * spend), from the Google Ads API or GA4's Google Ads link: the hub reads
 * their Google Ads numbers one way or the other.
 */
export async function clientsWithGoogleAdsSpend(days = 60): Promise<Map<string, number>> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const rows = await db
    .select({ code: kpiDaily.clientIdCode, total: sql<number>`sum(${kpiDaily.value})` })
    .from(kpiDaily)
    .where(
      and(
        or(and(eq(kpiDaily.source, "ga4"), eq(kpiDaily.metric, "google_ads_cost")), and(eq(kpiDaily.source, "google_ads"), eq(kpiDaily.metric, "cost"))),
        gte(kpiDaily.day, since),
        gt(kpiDaily.value, 0),
      ),
    )
    .groupBy(kpiDaily.clientIdCode);
  return new Map(rows.map((r) => [r.code.toUpperCase(), Number(r.total)]));
}

/**
 * The profile checklist for some clients (all when `codes` is omitted), in a
 * fixed number of queries however many clients there are — the summary page
 * used to fire one request per client.
 */
export async function loadClientChecklists(codes?: string[]): Promise<Map<string, ClientChecklist>> {
  const only = <T>(col: T) => (codes ? [inArray(col as never, codes)] : []);
  const [clients, voices, guides, steps, folders, klaviyo, googleAds] = await Promise.all([
    db
      .select({
        clientIdCode: aac.clientIdCode,
        rawData: aac.rawData,
        onboardingDate: aac.onboardingDate,
        asanaProjectGid: aac.asanaProjectGid,
      })
      .from(aac)
      .where(and(...only(aac.clientIdCode))),
    db.select().from(clientBrandVoice).where(and(...only(clientBrandVoice.clientIdCode))),
    db
      .select({
        clientIdCode: clientBrandGuidelines.clientIdCode,
        logo: clientBrandGuidelines.summaryLogo,
        colors: clientBrandGuidelines.summaryColors,
        typography: clientBrandGuidelines.summaryTypography,
      })
      .from(clientBrandGuidelines)
      .where(and(...only(clientBrandGuidelines.clientIdCode))),
    db
      .select({ clientIdCode: clientOnboardingSteps.clientIdCode, stepKey: clientOnboardingSteps.stepKey, status: clientOnboardingSteps.status })
      .from(clientOnboardingSteps)
      .where(and(inArray(clientOnboardingSteps.status, [...DONE_STATUSES]), ...only(clientOnboardingSteps.clientIdCode))),
    db
      .select({ clientIdCode: driveFolders.clientIdCode })
      .from(driveFolders)
      .where(and(eq(driveFolders.folderType, "client"), ...only(driveFolders.clientIdCode))),
    clientsWithKlaviyo(),
    clientsWithGoogleAdsSpend(),
  ]);

  const voiceBy = new Map(voices.map((v) => [v.clientIdCode, v]));
  const guideBy = new Map(guides.map((g) => [g.clientIdCode, g]));
  const stepsBy = new Map<string, Set<string>>();
  // Skipped steps show as N/A on the profile (the Operations items).
  const skippedBy = new Map<string, Set<string>>();
  for (const s of steps) {
    if (s.status !== "skipped") continue;
    skippedBy.set(s.clientIdCode, (skippedBy.get(s.clientIdCode) ?? new Set<string>()).add(s.stepKey));
  }
  for (const s of steps) {
    const set = stepsBy.get(s.clientIdCode) ?? new Set<string>();
    set.add(s.stepKey);
    stepsBy.set(s.clientIdCode, set);
  }
  const withFolders = new Set(folders.map((f) => f.clientIdCode));

  const out = new Map<string, ClientChecklist>();
  for (const c of clients) {
    // 1o8 itself isn't a client to onboard.
    if (c.clientIdCode.toUpperCase() === INTERNAL_CLIENT_CODE) continue;
    const g = guideBy.get(c.clientIdCode);
    const logo = g?.logo;
    out.set(
      c.clientIdCode,
      buildClientChecklist({
        clientIdCode: c.clientIdCode,
        rawData: (c.rawData ?? {}) as Record<string, unknown>,
        onboardingDate: c.onboardingDate ? c.onboardingDate.toISOString().slice(0, 10) : null,
        asanaProjectGid: c.asanaProjectGid,
        brandVoice: voiceBy.get(c.clientIdCode) ?? null,
        guidelines: g
          ? {
              hasLogo: !!(logo?.primary_url || logo?.primary_description),
              colors: g.colors?.length ?? 0,
              hasTypography: !!g.typography?.primary?.family,
            }
          : null,
        klaviyoConnected: klaviyo.has(c.clientIdCode.toUpperCase()),
        googleAdsReporting: googleAds.has(c.clientIdCode.toUpperCase()),
        driveFoldersCreated: withFolders.has(c.clientIdCode),
        completedSteps: stepsBy.get(c.clientIdCode) ?? new Set(),
        skippedSteps: skippedBy.get(c.clientIdCode) ?? new Set(),
      }),
    );
  }
  return out;
}
