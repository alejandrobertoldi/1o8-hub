// ═══════════════════════════════════════════════════════════════
// Client welcome email (onboarding step "send_onboarding_email").
// Follows the Client Onboarding SOP v2 (April 2026): Phase 2.2 welcome
// template, the Phase 2.3 access checklist (details from Phase 4) and the
// 15-day timeline. Pure, so the preview and the sent email are the same.
// ═══════════════════════════════════════════════════════════════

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

/** Access the team needs, by platform (SOP Phase 4). */
const ACCESS_ITEMS: string[] = [
  `<strong>Google Analytics (GA4)</strong>: Admin → Property access management → Add users → <strong>analytics@1o8.agency</strong> (the letter “o”, not zero) as Editor or Administrator.`,
  `<strong>Google Tag Manager</strong>: Admin → User Management → Add user → <strong>analytics@1o8.agency</strong> as Administrator.`,
  `<strong>Google Ads</strong>: send us your 10-digit Customer ID (top-right corner). We'll send a link request from our manager account; please approve it.`,
  `<strong>Meta Business Manager</strong>: Settings → Partners → Add partner → Partner ID <strong>251576439049474</strong>. Share Ad Accounts, Pages, Instagram accounts, Pixels, Catalogs and Lead Forms with Admin permission.`,
  `<strong>LinkedIn Ads</strong> (if applicable): Partners → Add partner → Business Manager ID <strong>7430310643175432192</strong>. Share Ad Accounts, Company Pages and the Insight Tag.`,
  `<strong>TikTok Ads</strong> (if applicable): Assets → Permissions → Add user → <strong>analytics@1o8.agency</strong> as Admin.`,
  `<strong>Shopify</strong>: Settings → Users and permissions → Collaborators. Send us the collaborator request code and your store URL.`,
  `<strong>WordPress / Squarespace / Webflow</strong>: add <strong>derrick.haisman@1o8.agency</strong> as Administrator.`,
  `<strong>Search Console, Business Profile and Merchant Center</strong>: add us with full / manager / admin access.`,
  `<strong>Email marketing or CRM</strong> (Klaviyo, HubSpot, Mailchimp): add <strong>tiffani.bassett@1o8.agency</strong> as Admin.`,
  `<strong>Brand assets</strong>: logos, fonts, photos, videos and brand guidelines.`,
];

export function buildWelcomeEmail(input: WelcomeEmailInput): { subject: string; html: string } {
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
    <p style="margin:0 0 8px;">These are the platforms and information we need to get started. Only the ones that apply to your scope; our team can help with any step.</p>
    <ul style="padding-left:20px;margin:8px 0;">${ACCESS_ITEMS.map(li).join("")}</ul>
    <p style="margin:8px 0 0;">If an account uses two-factor authentication, let us know who can approve the codes and we'll set it up together on a quick call.</p>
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
