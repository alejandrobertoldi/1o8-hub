// ═══════════════════════════════════════════════════════════════
// Client onboarding = the client profile is complete.
//
// Every item is read from the profile itself (AAC row, Brand Voice, Brand
// Guidelines, KPI sources, Asana/Drive setup), so the checklist can't drift
// from what's actually filled in. Items depend on the services the client
// pays for ("Service: X" on the AAC row): Klaviyo only matters with Email,
// Meta / Google Ads with Paid Media, and so on.
//
// The few things the hub can't see (we were given access to their Meta
// Business, the welcome email went out) are checked by hand. Any item can be
// marked "N/A" for one client. Both live on the AAC row as
// `Onboarding: <item key>` = "done" | "na".
// ═══════════════════════════════════════════════════════════════

import { clientServices } from "@/lib/clients/sow";
import { parseClientKpis, MAIN_KPIS_FIELD } from "@/lib/clients/kpis";

export const CHECK_FIELD_PREFIX = "Onboarding: ";
export const checkField = (key: string) => `${CHECK_FIELD_PREFIX}${key}`;

/**
 * What each part of the profile needs: an item applies when the client has at
 * least one of these AAC services. Anything not listed here (basics, contract,
 * AM/PM, contacts, brand guidelines, operations) applies to every client.
 * Audit, Consulting, Impact Tag, BwP, Flex Bank of Hours and Other ask for
 * nothing extra, so a photo shoot only needs the basics + brand guidelines.
 */
const SERVICE_NEEDS = {
  email: ["Email", "Email Marketing", "Email Setup"],
  meta: ["Meta", "Paid Media"],
  googleAds: ["Google", "Paid Media"],
  web: ["Website", "Website Design", "Website Maintenance", "CRO"],
  seo: ["SEO", "Blogs"],
  social: ["Organic Social", "Influencer Marketing"],
  /** Executive Strategist: strategy and performance work. */
  strategist: [
    "Strategy", "Brand Strategy", "Paid Media", "Google", "Meta", "SEO", "Email", "Email Marketing", "CRO",
    "Amazon (1O8)", "Instacart", "LinkedIn", "Affiliate",
  ],
  /** Creative Manager: anything that produces creative. */
  creative: ["Photo/Video", "Brand", "Brand Strategy", "Website Design", "Organic Social", "Paid Media", "Meta"],
  /** Brand Voice basics: services that write copy for the brand. */
  brandVoice: [
    "SEO", "Blogs", "Email", "Email Marketing", "Organic Social", "Paid Media", "Meta", "Google", "LinkedIn",
    "Website", "Website Design", "Brand", "Brand Strategy", "Influencer Marketing",
  ],
  /** KPIs and targets: performance services. */
  kpis: [
    "Paid Media", "Google", "Meta", "SEO", "Blogs", "Email", "Email Marketing", "CRO", "Amazon (1O8)", "Instacart",
    "LinkedIn", "Affiliate", "Dashboard", "Strategy",
  ],
  /** GA4 property + access: services measured on the site. */
  ga4: [
    "Paid Media", "Google", "Meta", "SEO", "Blogs", "CRO", "Website", "Website Design", "Website Maintenance",
    "Dashboard", "Strategy",
  ],
} as const;
export type ServiceNeed = keyof typeof SERVICE_NEEDS;

/**
 * Which service-dependent items apply. With no services checked yet we can't
 * tell, so everything applies (nothing is hidden by mistake); the Contract
 * section flags the missing services.
 */
export function serviceNeeds(raw: Record<string, unknown>): Record<ServiceNeed, boolean> & { anyService: boolean } {
  const services = new Set(clientServices(raw));
  const any = services.size > 0;
  const need = (n: ServiceNeed) => !any || SERVICE_NEEDS[n].some((s) => services.has(s));
  return {
    anyService: any,
    email: need("email"),
    meta: need("meta"),
    googleAds: need("googleAds"),
    web: need("web"),
    seo: need("seo"),
    social: need("social"),
    strategist: need("strategist"),
    creative: need("creative"),
    brandVoice: need("brandVoice"),
    kpis: need("kpis"),
    ga4: need("ga4"),
  };
}

export type ChecklistInput = {
  clientIdCode: string;
  rawData: Record<string, unknown>;
  onboardingDate: string | null;
  asanaProjectGid: string | null;
  brandVoice: {
    blogUrl: string;
    valueProp: string;
    tone: string;
    personality: string[];
    audience: { floor: string; middle: string; ceiling: string };
    voiceExamples: { offBrand: string; onBrand: string }[];
    signaturePhrases: string[];
    bannedPhrases: string[];
    competitors: { name: string; url: string }[];
    referencePosts: string[];
    keywords: unknown[];
    productFacts: string;
    internalLinks: unknown[];
  } | null;
  guidelines: { hasLogo: boolean; colors: number; hasTypography: boolean } | null;
  klaviyoConnected: boolean;
  /** GA4 reports Google Ads spend lately: the Google Ads ↔ GA4 link works. */
  googleAdsReporting?: boolean;
  driveFoldersCreated: boolean;
  /** client_onboarding_steps rows marked completed (setup_timeline, send_onboarding_email…). */
  completedSteps: ReadonlySet<string>;
  /** Steps skipped on the onboarding page: their profile items show as N/A. */
  skippedSteps?: ReadonlySet<string>;
};

/** Google shows customer IDs as 123-456-7890; anything that isn't 10 digits is kept as typed. */
export function formatGoogleAdsId(v: string): string {
  const d = v.replace(/\D/g, "");
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : v.trim();
}

export type ItemState = "done" | "missing" | "na";
export type ChecklistItem = {
  key: string;
  label: string;
  /** Where in the profile to fill it (path under /clients/<code>). */
  href: string;
  state: ItemState;
  /** Checked by hand (the hub can't detect it). */
  manual?: boolean;
  /** Why it applies, e.g. "Email" for Klaviyo. */
  service?: string;
  /** A plain AAC field that can be filled right from the checklist (else: open `href`). */
  field?: { key: string; type: "text" | "url" | "date" | "email" };
  /** A document to read the answer from (the SOW / quote for dates and term). */
  reference?: { label: string; url: string };
};
export type ChecklistSection = { key: string; label: string; items: ChecklistItem[]; done: number; total: number };
export type ClientChecklist = {
  sections: ChecklistSection[];
  done: number;
  total: number;
  percentage: number;
  /** The contract at a glance, for the onboarding page header. */
  contract: { sowUrl: string | null; sow: string; term: string; lastDay: string };
};

const OVERVIEW = "";
const VOICE = "/brand-voice";
const GUIDELINES = "/brand-guidelines";
const SOCIAL = "/web-social";
const ONBOARDING = "/onboarding";

const has = (v: unknown) => (Array.isArray(v) ? v.length > 0 : String(v ?? "").trim() !== "");

export function buildClientChecklist(input: ChecklistInput): ClientChecklist {
  const raw = input.rawData;
  const s = (k: string) => String(raw[k] ?? "").trim();
  const needs = serviceNeeds(raw);
  const bv = input.brandVoice;
  const sowUrl = s("SOWURL");
  const sowRef = sowUrl ? { reference: { label: "SOW / quote", url: sowUrl } } : {};
  const gl = input.guidelines;

  /** `step`: the onboarding step this item mirrors (skipped there = N/A here). */
  type Def = Omit<ChecklistItem, "state"> & { done: boolean; applies?: boolean; step?: string };
  const sections: { key: string; label: string; defs: Def[] }[] = [
    {
      key: "basics",
      label: "Basics",
      defs: [
        { key: "status", label: "Client status", href: OVERVIEW, done: has(s("ClientStatus")) },
        { key: "start_date", label: "Start date", href: OVERVIEW, done: has(input.onboardingDate), field: { key: "OnboardingDate", type: "date" }, ...sowRef },
        { key: "website", label: "Website", href: SOCIAL, done: has(s("BrandURL")), field: { key: "BrandURL", type: "url" } },
      ],
    },
    {
      key: "contract",
      label: "Contract",
      defs: [
        { key: "services", label: "Services checked", href: OVERVIEW, done: needs.anyService },
        { key: "tier", label: "Tier", href: OVERVIEW, done: has(s("Tier")), field: { key: "Tier", type: "text" } },
        { key: "retainer", label: "Retainer type", href: OVERVIEW, done: has(s("RetainerType")), field: { key: "RetainerType", type: "text" } },
        { key: "sow_link", label: "SOW / quote document", href: OVERVIEW, done: has(sowUrl), field: { key: "SOWURL", type: "url" } },
        { key: "sow", label: "SOW", href: OVERVIEW, done: has(s("SOW")), field: { key: "SOW", type: "text" } },
        { key: "term", label: "Term / last day", href: OVERVIEW, done: has(s("Term")) || has(s("Last Day of Term")), field: { key: "Last Day of Term", type: "text" }, ...sowRef },
        { key: "hours", label: "Estimated hours / month", href: OVERVIEW, done: has(s("Estimated Hours TOTAL")), field: { key: "Estimated Hours TOTAL", type: "text" } },
      ],
    },
    {
      key: "team",
      label: "Team",
      defs: [
        { key: "team_strategist", label: "Executive Strategist", href: OVERVIEW, done: has(s("ExecutiveStrategist_MF")), applies: needs.strategist },
        { key: "team_am", label: "Account Manager", href: OVERVIEW, done: has(s("AccountManager_MF")) },
        { key: "team_pm", label: "Project Manager", href: OVERVIEW, done: has(s("ProjectManager_MF")) },
        { key: "team_creative", label: "Creative Manager", href: OVERVIEW, done: has(s("DesignManager_MF")), applies: needs.creative },
        { key: "team_email", label: "Email Manager", href: OVERVIEW, done: has(s("EmailManager_1o8")), applies: needs.email, service: "Email" },
        { key: "team_web", label: "Web Manager", href: OVERVIEW, done: has(s("WebManager_1o8")), applies: needs.web, service: "Website" },
        { key: "team_seo", label: "SEO Manager", href: OVERVIEW, done: has(s("SEOManager_MF")), applies: needs.seo, service: "SEO" },
        { key: "team_paid", label: "Paid Media Manager", href: OVERVIEW, done: has(s("PPCManager_MF")), applies: needs.meta || needs.googleAds, service: "Paid Media" },
        { key: "team_social", label: "Social Media Manager", href: OVERVIEW, done: has(s("SocialMediaManager_108")), applies: needs.social, service: "Organic Social" },
      ],
    },
    {
      key: "contacts",
      label: "Contacts",
      defs: [
        { key: "contact_main", label: "Main client contact", href: OVERVIEW, done: has(s("ClientContactEmail1")) },
        { key: "contact_billing", label: "Billing contact", href: OVERVIEW, done: [1, 2, 3, 4].some((i) => has(s(`Billingemail${i}`))), field: { key: "Billingemail1", type: "email" } },
      ],
    },
    {
      key: "brand_voice",
      label: "Brand Voice",
      defs: [
        { key: "bv_value_prop", label: "What the brand does", href: VOICE, done: has(bv?.valueProp), applies: needs.brandVoice },
        { key: "bv_audience", label: "Audience", href: VOICE, done: !!bv && Object.values(bv.audience ?? {}).some(has), applies: needs.brandVoice },
        { key: "bv_tone", label: "Tone & personality", href: VOICE, done: has(bv?.tone) || has(bv?.personality), applies: needs.brandVoice },
        { key: "bv_examples", label: "Off-brand vs. on-brand example", href: VOICE, done: !!bv?.voiceExamples.some((e) => has(e.offBrand) && has(e.onBrand)), applies: needs.brandVoice },
        { key: "bv_words", label: "Words we use / never use", href: VOICE, done: has(bv?.signaturePhrases) || has(bv?.bannedPhrases), applies: needs.brandVoice },
        { key: "bv_competitors", label: "Competitors", href: VOICE, done: !!bv?.competitors.some((c) => has(c.name)), applies: needs.brandVoice },
        { key: "bv_blog", label: "Blog / site URL", href: VOICE, done: has(bv?.blogUrl), applies: needs.seo, service: "SEO" },
        { key: "bv_reference_posts", label: "Reference posts", href: VOICE, done: has(bv?.referencePosts), applies: needs.seo, service: "SEO" },
        { key: "bv_keywords", label: "Pillar keywords", href: VOICE, done: has(bv?.keywords), applies: needs.seo, service: "SEO" },
        { key: "bv_product_facts", label: "Product facts", href: VOICE, done: has(bv?.productFacts), applies: needs.seo, service: "SEO" },
      ],
    },
    {
      key: "brand_guidelines",
      label: "Brand Guidelines",
      defs: [
        { key: "bg_logo", label: "Logo", href: GUIDELINES, done: !!gl?.hasLogo },
        { key: "bg_colors", label: "Brand colors", href: GUIDELINES, done: (gl?.colors ?? 0) > 0 },
        { key: "bg_typography", label: "Typography", href: GUIDELINES, done: !!gl?.hasTypography },
      ],
    },
    {
      key: "web_social",
      label: "Website & Social",
      defs: [
        ...(["Instagram", "Facebook", "TikTok", "LinkedIn", "YouTube", "Pinterest", "XTwitter"] as const).map((k) => ({
          key: `social_${k.toLowerCase()}`,
          label: k === "XTwitter" ? "X (Twitter)" : k,
          href: SOCIAL,
          done: has(s(k)),
          applies: needs.social,
          service: "Organic Social",
        })),
      ],
    },
    {
      key: "kpis",
      label: "KPIs",
      defs: (() => {
        const kpis = parseClientKpis(s(MAIN_KPIS_FIELD) || null);
        return [
          { key: "kpi_defined", label: "Main KPIs chosen", href: OVERVIEW, done: kpis.length > 0 || has(s("Main KPI")), applies: needs.kpis },
          { key: "kpi_targets", label: "A target on every KPI", href: OVERVIEW, done: kpis.length > 0 && kpis.every((k) => has(k.target)), applies: needs.kpis },
        ];
      })(),
    },
    {
      key: "connections",
      label: "Connections",
      defs: [
        // The GA4 / Meta pickers only list accounts 1o8 can already read, so a
        // property or ad account on file means the access exists.
        { key: "conn_ga4", label: "GA4 property", href: OVERVIEW, done: has(s("GA4Property")), applies: needs.ga4 },
        { key: "access_ga4", label: "GA4 access granted to 1o8", href: ONBOARDING, done: has(s("GA4Property")), manual: true, applies: needs.ga4 },
        { key: "conn_shopify", label: "Shopify store", href: OVERVIEW, done: has(s("ShopifyStore")), field: { key: "ShopifyStore", type: "text" }, applies: needs.web, service: "Website" },
        { key: "access_shopify", label: "Shopify admin access (collaborator)", href: ONBOARDING, done: false, manual: true, applies: needs.web, service: "Website" },
        { key: "conn_klaviyo", label: "Klaviyo key", href: OVERVIEW, done: input.klaviyoConnected, applies: needs.email, service: "Email" },
        { key: "access_klaviyo", label: "Klaviyo user access", href: ONBOARDING, done: false, manual: true, applies: needs.email, service: "Email" },
        { key: "conn_meta", label: "Meta ad account", href: OVERVIEW, done: has(s("MetaAdAccount")), applies: needs.meta, service: "Meta" },
        { key: "access_meta", label: "Meta Business partner access", href: ONBOARDING, done: has(s("MetaAdAccount")), manual: true, applies: needs.meta, service: "Meta" },
        // Google Ads numbers come through GA4's Google Ads link, so spend there means it's connected.
        { key: "conn_google_ads", label: "Google Ads account", href: OVERVIEW, done: has(s("GoogleAdsCustomerId")) || !!input.googleAdsReporting, field: { key: "GoogleAdsCustomerId", type: "text" }, applies: needs.googleAds, service: "Google" },
        { key: "access_google_ads", label: "Google Ads access (MCC link)", href: ONBOARDING, done: false, manual: true, applies: needs.googleAds, service: "Google" },
      ],
    },
    {
      key: "operations",
      label: "Operations",
      defs: [
        { key: "ops_asana", label: "Asana project", href: ONBOARDING, done: has(input.asanaProjectGid) || input.completedSteps.has("setup_asana"), step: "setup_asana" },
        { key: "ops_drive", label: "Drive folders", href: ONBOARDING, done: input.driveFoldersCreated || input.completedSteps.has("drive_folders"), step: "drive_folders" },
        { key: "ops_welcome_email", label: "Welcome email sent", href: ONBOARDING, done: input.completedSteps.has("send_onboarding_email"), manual: true, step: "send_onboarding_email" },
      ],
    },
  ];

  const built: ChecklistSection[] = sections
    .map(({ key, label, defs }) => {
      const items: ChecklistItem[] = defs
        .filter((d) => d.applies !== false)
        .map((d) => {
          const mark = s(checkField(d.key)).toLowerCase();
          const skipped = !!d.step && !!input.skippedSteps?.has(d.step);
          const state: ItemState = mark === "na" || skipped ? "na" : d.done || (d.manual && mark === "done") ? "done" : "missing";
          return { key: d.key, label: d.label, href: d.href, manual: d.manual, service: d.service, field: d.field, reference: d.reference, state };
        });
      const counted = items.filter((i) => i.state !== "na");
      return { key, label, items, done: counted.filter((i) => i.state === "done").length, total: counted.length };
    })
    .filter((sec) => sec.items.length > 0);

  const done = built.reduce((a, sec) => a + sec.done, 0);
  const total = built.reduce((a, sec) => a + sec.total, 0);
  return {
    sections: built,
    done,
    total,
    percentage: total ? Math.round((done / total) * 100) : 0,
    contract: { sowUrl: sowUrl || null, sow: s("SOW"), term: s("Term"), lastDay: s("Last Day of Term") },
  };
}
