// ═══════════════════════════════════════════════════════════════
// Client onboarding — Drive folder tree definition
// Each new client gets this folder structure in the 1o8 Team Drive. It
// is the fallback for the AAC sheet's "Drive Structure (Proposed)" tab,
// which the hub reads first (sheet-folder-tree.server.ts). Same layout:
// "{CIC} - 01 📋 Admin" … "{CIC} - 99 🗄️ Archive", every folder prefixed
// with the client code.
// ═══════════════════════════════════════════════════════════════

export interface FolderNode {
  name: string;
  /** Stored in drive_folders.folder_type for lookups */
  type: string;
  children?: FolderNode[];
}

/** Leaf folders under a parent, typed "<parent type>_<slug>". */
const leaves = (parent: string, names: string[]): FolderNode[] =>
  names.map((name) => ({
    name,
    type: `${parent}_${name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`,
  }));

/**
 * The complete folder tree created for each new client. Level 0 (root) is the
 * client folder itself, "{CIC} - {Client Name}"; every folder below is named
 * "{CIC} - {name}".
 */
export const CLIENT_FOLDER_TREE: FolderNode[] = [
  {
    name: "01 📋 Admin",
    type: "admin",
    children: leaves("admin", ["01 - Contracts & SOWs", "02 - Billing", "03 - Onboarding & Access"]),
  },
  {
    name: "02 📊 Strategy & Reporting",
    type: "strategy_reporting",
    children: leaves("strategy", ["01 - Strategy & Plans", "02 - Reports", "03 - Meeting Notes"]),
  },
  {
    name: "03 🗂️ Client Resources",
    type: "client_resources",
    children: [
      { name: "01 - Brand Guidelines", type: "guidelines", children: leaves("guidelines", ["Brand Book", "Logo Files", "Typography"]) },
      { name: "02 - Fonts", type: "fonts", children: leaves("fonts", ["Primary Fonts", "Secondary Fonts"]) },
      { name: "03 - Images", type: "resource_images", children: leaves("resource_images", ["Product Images", "Lifestyle Images", "Team / People", "Other"]) },
      { name: "04 - Videos", type: "resource_videos", children: leaves("resource_videos", ["Brand Videos", "Product Videos", "Raw Footage"]) },
      { name: "05 - Certifications", type: "certificates", children: leaves("certificates", ["Awards", "Industry Certifications", "Legal Documents"]) },
    ],
  },
  {
    name: "04 🎨 Creative",
    type: "creative",
    children: [
      { name: "01 - Briefings", type: "creative_briefings", children: leaves("creative_briefings", ["Approved", "Incoming"]) },
      { name: "02 - Projects", type: "creative_projects", children: leaves("creative_projects", ["2026"]) },
      { name: "03 - Creatives by Type", type: "creative_by_type", children: leaves("creative_by_type", ["Ads", "Branding", "Email", "Website"]) },
      { name: "04 - Templates", type: "creative_templates", children: leaves("creative_templates", ["Ads", "Email", "Website"]) },
    ],
  },
  {
    name: "05 📣 Paid Media",
    type: "paid_media",
    children: [
      { name: "01 - Strategy", type: "paid_strategy", children: leaves("paid_strategy", ["Benchmark", "Briefing", "Planning"]) },
      { name: "02 - Creative", type: "paid_creative", children: leaves("paid_creative", ["By Month"]) },
      { name: "03 - Tracking", type: "paid_tracking", children: leaves("paid_tracking", ["GTM"]) },
      { name: "04 - Reporting", type: "paid_reporting", children: leaves("paid_reporting", ["Dashboards", "Reports & Insights"]) },
      { name: "05 - Optimization", type: "paid_optimization", children: leaves("paid_optimization", ["Tests"]) },
      { name: "06 - Templates", type: "paid_templates", children: leaves("paid_templates", ["Reporting", "Strategy Document"]) },
      { name: "07 - Admin", type: "paid_admin", children: leaves("paid_admin", ["SOPs"]) },
    ],
  },
  {
    name: "06 📱 Organic Social",
    type: "organic_social",
    children: [
      { name: "01 - Strategy", type: "social_strategy", children: leaves("social_strategy", ["Audience & Competitor Research", "Strategy & Content Pillars"]) },
      { name: "02 - Calendars", type: "social_calendars", children: leaves("social_calendars", ["Key Dates & Campaigns", "Monthly Calendars"]) },
      { name: "03 - Posts", type: "social_posts", children: leaves("social_posts", ["Approved", "In Review", "Published"]) },
      { name: "04 - Assets", type: "social_assets", children: leaves("social_assets", ["Photos", "Templates", "UGC", "Videos & Reels"]) },
      { name: "05 - Community", type: "social_community", children: leaves("social_community", ["Response Guidelines"]) },
      { name: "06 - Reporting", type: "social_reporting", children: leaves("social_reporting", ["Monthly Reports"]) },
    ],
  },
  {
    name: "07 📧 Email",
    type: "email",
    children: leaves("email", ["01 - Calendars", "02 - Campaigns", "03 - Flows", "04 - Reports"]),
  },
  {
    name: "08 🔍 SEO",
    type: "seo",
    children: [
      ...leaves("seo", ["01 - Keyword Research", "02 - Audits & Workbooks", "03 - Content"]),
      { name: "04 - Reports", type: "seo_reports", children: leaves("seo_reports", ["Gap Analysis", "Performance Report"]) },
    ],
  },
  {
    name: "09 💻 WebDev",
    type: "webdev",
    children: leaves("webdev", ["01 - Site Documents", "02 - SEO Docs", "03 - Assets"]),
  },
  { name: "99 🗄️ Archive", type: "archive" },
];
