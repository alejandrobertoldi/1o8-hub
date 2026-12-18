// ═══════════════════════════════════════════════════════════════
// Client welcome email (onboarding step "send_onboarding_email").
// Follows the Client Onboarding SOP v2 (April 2026): Phase 2.2 welcome
// template, the access checklist the team sends (Phase 2.3) and the
// 15-day timeline. Pure, so the preview and the sent email are the same.
// ═══════════════════════════════════════════════════════════════

import { serviceNeeds, type ServiceNeed } from "./checklist";

export interface WelcomeTeamMember {
  role: string;
  name: string;
  email?: string | null;
}

export interface WelcomeEmailInput {
  clientName: string;
  /** First name of the client's primary contact, when known. */
  contactName?: string | null;
  /** The Account Manager who signs the email (primary point of contact). */
  accountManager?: WelcomeTeamMember | null;
  team: WelcomeTeamMember[];
  /** Booking link for the Discovery Call (Calendly or similar). */
  bookingUrl?: string | null;
  /** The client's folder in the 1o8 Drive, for brand assets. */
  driveFolderUrl?: string | null;
  /** The client's Access Checklist doc, once it is shared with them. */
  accessChecklistUrl?: string | null;
  /** The AAC row: its services decide which checklist items are asked for. */
  rawData?: Record<string, unknown>;
}

/** Roles shown in "Your dedicated team", in this order (AAC raw_data keys → label). */
export const WELCOME_TEAM_ROLES: { key: string; label: string }[] = [
  { key: "AccountManager_MF", label: "Account Manager" },
  { key: "ExecutiveStrategist_MF", label: "Strategist" },
  { key: "ProjectManager_MF", label: "Project Manager" },
  { key: "PPCManager_MF", label: "Paid Media" },
  { key: "DesignManager_MF", label: "Creative" },
  { key: "SEOManager_MF", label: "SEO" },
  { key: "EmailManager_1o8", label: "Email" },
  { key: "WebManager_1o8", label: "Web" },
  { key: "SocialMediaManager_108", label: "Social Media" },
];

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const INK = "#2C2B35";
const YELLOW = "#F7BF1D";
const SLATE = "#817F8A";

const h2 = (t: string) =>
  `<h2 style="margin:28px 0 10px;font-size:16px;color:${INK};border-left:4px solid ${YELLOW};padding-left:10px;">${t}</h2>`;
const li = (html: string) => `<li style="margin-bottom:6px;">${html}</li>`;
const link = (href: string, text: string) => `<a href="${esc(href)}" style="color:${INK};font-weight:600;">${esc(text)}</a>`;

/**
 * The 1O8 Access Checklist, as the team sends it to clients (the per-client
 * "Access Checklist" docs in the Team Drive, e.g. Merkato's, Dec 2026).
 */
export type AccessChecklistItem = {
  html: string;
  /** Asked for only when the client has a service with one of these needs (see checklist.ts); else always. */
  needs?: ServiceNeed[];
};
export const ACCESS_CHECKLIST: { section: string; items: AccessChecklistItem[] }[] = [
  {
    section: "Access",
    items: [
      { html: `<strong>Google Analytics</strong>: grant admin access to <strong>analytics@1o8.agency</strong>.`, needs: ["ga4"] },
      { html: `<strong>Google Tag Manager</strong>: grant admin access to <strong>analytics@1o8.agency</strong>.`, needs: ["ga4"] },
      { html: `<strong>Google Merchant Center</strong>: grant admin access to <strong>analytics@1o8.agency</strong>. If you don't have one set up, our team can help.`, needs: ["googleAds"] },
    ],
  },
  {
    section: "Paid media",
    items: [
      { html: `<strong>Google Ads</strong>: send us your Google Ads ID (it can be created with the same email as your Google Analytics account). We'll request admin access from analytics@1o8.agency; please accept the request that arrives in the admin inbox.`, needs: ["googleAds"] },
      { html: `<strong>Meta Business Manager</strong>: add 1o8 as a Partner with admin access to the Ad account, Pixel, Facebook Page and Instagram (plus catalogs and Lead Ads if you use them). <strong>Partner ID: 251576439049474</strong>.`, needs: ["meta"] },
      { html: `<strong>Facebook Page</strong>: send us your Business Manager ID and we'll request access. Page and ad account need separate permissions: click each asset on the left, grant permissions on the right, then confirm.`, needs: ["meta", "social"] },
      { html: `<strong>TikTok</strong> (if applicable).`, needs: ["meta", "social"] },
    ],
  },
  {
    section: "Website / CMS",
    items: [{ html: `<strong>Shopify</strong>: send us the URL you use to log in and the collaborator request code for your store; we'll request access as a partner.`, needs: ["web"] }],
  },
  {
    section: "Brand assets",
    items: [
      { html: `Brand messaging guidelines, logo assets and media style guides (if available).` },
      { html: `Any pitch, sales or brand decks and marketing assets that help us learn the brand; PR strategy.` },
    ],
  },
  {
    section: "Creative assets",
    items: [
      { html: `Fonts, photography, videos and designed assets (via your DAM, Dropbox or Google Drive), in the highest resolution available (.png images, .mp4 videos).` },
      { html: `Past creative: successful and unsuccessful examples or campaigns.` },
    ],
  },
  {
    section: "Product",
    items: [{ html: `Full product catalog: item names, SKUs, UPCs, ASINs, descriptions and details.` }],
  },
  {
    section: "Additional, if applicable",
    items: [
      { html: `Email lists, historical and sales data, dashboards or reports.`, needs: ["email", "kpis"] },
      { html: `Trade show, marketing &amp; promo and content calendars; affiliate information.` },
      { html: `Retail zip codes for geo-targeting opportunities.`, needs: ["meta", "googleAds"] },
    ],
  },
];

/** How-to links sent with the checklist ("Guides + support"). */
export const ACCESS_GUIDES: { label: string; url: string; needs?: ServiceNeed[] }[] = [
  { label: "Grant admin access to Facebook Business Manager", url: "https://www.facebook.com/business/help/2169003770027706?id=2190812977867143", needs: ["meta"] },
  { label: "Find your FB Business Manager ID", url: "https://www.facebook.com/business/help/1181250022022158?id=180505742745347", needs: ["meta", "social"] },
  { label: "Grant Facebook Page edit access", url: "https://www.facebook.com/help/187316341316631", needs: ["meta", "social"] },
  { label: "Grant access to Google Ads", url: "https://support.google.com/google-ads/answer/6372672?hl=en", needs: ["googleAds"] },
  { label: "Grant access to Google Analytics", url: "https://support.google.com/analytics/answer/2884495?hl=en", needs: ["ga4"] },
  { label: "Grant access to Google Merchant Center", url: "https://support.google.com/merchants/answer/12160472?hl=en", needs: ["googleAds"] },
  { label: "Grant access to Microsoft Advertising", url: "https://help.ads.microsoft.com/#apex/ads/en/52004/0", needs: ["googleAds"] },
];

/**
 * The checklist for one client: items whose services the client doesn't have
 * are left out (a photo shoot isn't asked for Google Ads or Shopify). With no
 * services checked yet, everything is asked (serviceNeeds treats it as "all").
 */
export function accessChecklistFor(rawData: Record<string, unknown> = {}): {
  sections: { section: string; items: string[] }[];
  guides: { label: string; url: string }[];
} {
  const needs = serviceNeeds(rawData);
  const asked = (n?: ServiceNeed[]) => !n || n.some((k) => needs[k]);
  return {
    sections: ACCESS_CHECKLIST.map((g) => ({ section: g.section, items: g.items.filter((i) => asked(i.needs)).map((i) => i.html) })).filter(
      (g) => g.items.length > 0,
    ),
    guides: ACCESS_GUIDES.filter((g) => asked(g.needs)).map(({ label, url }) => ({ label, url })),
  };
}

export function buildWelcomeEmail(input: WelcomeEmailInput): { subject: string; html: string } {
  const checklist = accessChecklistFor(input.rawData);
  const greeting = esc(input.contactName?.trim() || input.clientName);
  const am = input.accountManager;
  const intro = am
    ? `My name is ${esc(am.name)}, I'm your Account Manager and I'll be your primary point of contact moving forward.`
    : `I'll be your primary point of contact moving forward.`;

  const booking = input.bookingUrl
    ? `Please pick a time here: ${link(input.bookingUrl, "schedule the Discovery Call")}.`
    : `We'll reach out in the next day to find a time that works for you.`;

  const assets = input.driveFolderUrl
    ? `<p style="margin:8px 0 0;">You can drop brand assets straight into ${link(input.driveFolderUrl, `your ${input.clientName} folder`)}.</p>`
    : "";

  const teamRows = input.team
    .map(
      (m) =>
        `<tr><td style="padding:4px 16px 4px 0;color:${SLATE};white-space:nowrap;">${esc(m.role)}</td><td style="padding:4px 0;"><strong>${esc(m.name)}</strong>${m.email ? ` · <a href="mailto:${esc(m.email)}" style="color:${INK};">${esc(m.email)}</a>` : ""}</td></tr>`,
    )
    .join("");
  const team = teamRows
    ? `${h2("4. Your dedicated team")}<table style="border-collapse:collapse;font-size:14px;">${teamRows}</table>`
    : "";

  const signature = am
    ? `${esc(am.name)}<br/>Account Manager · 1o8${am.email ? `<br/><a href="mailto:${esc(am.email)}" style="color:${INK};">${esc(am.email)}</a>` : ""}`
    : "The 1o8 team";

  const html = `
<div style="font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:640px;margin:0 auto;color:${INK};">
  <div style="background:${INK};padding:22px 24px;border-radius:12px 12px 0 0;">
    <h1 style="margin:0;font-size:22px;color:${YELLOW};">Welcome to 1o8</h1>
    <p style="margin:4px 0 0;font-size:13px;color:#ffffff;opacity:.8;">Your onboarding next steps</p>
  </div>
  <div style="background:#ffffff;border:1px solid #E6E5E1;border-top:none;padding:24px;border-radius:0 0 12px 12px;font-size:14px;line-height:1.6;">
    <p>Hi ${greeting},</p>
    <p>Great to have you on board! ${intro}</p>
    <p>Below is a quick rundown of the next steps to ensure a smooth start.</p>

    ${h2("1. Discovery Call (45–60 min)")}
    <p style="margin:0;">An initial meeting to deeply understand your business, goals and priorities. ${booking}</p>

    ${h2("2. Access checklist")}
    <p style="margin:0 0 8px;">The information, access and assets we need to get started. Please review it and provide access or directions where they apply to your scope.</p>
    ${input.accessChecklistUrl ? `<p style="margin:0 0 8px;">You can also track it in ${link(input.accessChecklistUrl, "your Access Checklist doc")}.</p>` : ""}
    ${checklist.sections.map(
      (g) => `<p style="margin:12px 0 2px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:${SLATE};">${g.section}</p><ul style="padding-left:20px;margin:4px 0;">${g.items.map(li).join("")}</ul>`,
    ).join("")}
    ${checklist.guides.length ? `<p style="margin:12px 0 2px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:${SLATE};">Guides + support</p>
    <ul style="padding-left:20px;margin:4px 0;">${checklist.guides.map((g) => li(link(g.url, g.label))).join("")}</ul>` : ""}
    <p style="margin:8px 0 0;">If you run into issues or confusion with any of the above, reach out to your point of contact and we'll set up instructions or a quick call to resolve it.</p>
    ${assets}

    ${h2("3. Timeline (15-day onboarding)")}
    <ul style="padding-left:20px;margin:8px 0;">
      ${li("<strong>Days 1–5:</strong> Discovery Call and account access setup")}
      ${li("<strong>Days 5–9:</strong> account audits and strategy build")}
      ${li("<strong>Days 9–11:</strong> kickoff meeting with the strategy presentation")}
      ${li("<strong>Days 11–14:</strong> creative production and campaign launch")}
      ${li("<strong>Day 15:</strong> onboarding closeout and transition to ongoing operations")}
    </ul>

    ${team}

    <p style="margin-top:28px;">Any questions or urgent items, just reply to this email. Thank you for your trust!</p>
    <p style="margin-top:16px;">Best,<br/>${signature}</p>
  </div>
</div>`;

  return { subject: `Welcome to 1o8 — Your onboarding next steps`, html };
}
