/**
 * Won deal → client. Pure: finds clients the deal may already be (so it is
 * linked, not duplicated) and builds the New Client form's starting values
 * from the deal. Field keys are the AAC sheet's, as the client page uses them.
 */
import { AAC_SERVICES } from "@/lib/clients/sow";
import { companyKey, domainOf, FREE_MAIL } from "./quotient";
import type { OpportunityView } from "./index";

export type ClientRow = { clientIdCode: string; clientName: string | null; clientStatus: string | null; rawData: Record<string, unknown> };
export type ClientMatch = { clientIdCode: string; clientName: string | null; clientStatus: string | null; reason: "name" | "email" | "domain" };

type DealLike = Pick<OpportunityView, "prospectName" | "website" | "contactEmail" | "otherEmails">;

const str = (v: unknown) => String(v ?? "").trim();
const emailKeys = (raw: Record<string, unknown>) =>
  Object.entries(raw)
    .filter(([k]) => /^(ClientContactEmail|Billingemail|BillingEmail)\d$/.test(k))
    .map(([, v]) => str(v).toLowerCase())
    .filter(Boolean);
const businessDomain = (s: string | null | undefined) => {
  const d = domainOf(s);
  return d && !FREE_MAIL.has(d) ? d : null;
};

/** Clients that look like this deal: same company name, a shared contact email, or the same business domain. */
export function matchClients(deal: DealLike, clients: ClientRow[]): ClientMatch[] {
  const name = companyKey(deal.prospectName);
  const emails = [deal.contactEmail, ...deal.otherEmails].filter(Boolean).map((e) => e!.toLowerCase());
  const domains = new Set([deal.website, ...emails].map(businessDomain).filter(Boolean) as string[]);
  const out: ClientMatch[] = [];
  for (const c of clients) {
    const raw = c.rawData ?? {};
    const names = [c.clientName, str(raw.BrandName)].map(companyKey).filter((k) => k.length >= 3);
    const cEmails = emailKeys(raw);
    const cDomains = new Set([str(raw.BrandURL), ...cEmails].map(businessDomain).filter(Boolean) as string[]);
    const reason: ClientMatch["reason"] | null =
      name.length >= 3 && names.some((n) => n === name || n.includes(name) || name.includes(n))
        ? "name"
        : emails.some((e) => cEmails.includes(e))
          ? "email"
          : [...domains].some((d) => cDomains.has(d))
            ? "domain"
            : null;
    if (reason) out.push({ clientIdCode: c.clientIdCode, clientName: c.clientName, clientStatus: c.clientStatus, reason });
  }
  return out;
}

/** Deal project types → AAC service columns. */
const SERVICE_MAP: Record<string, string[]> = {
  "Paid Media": ["Paid Media"],
  "Retail Media": ["Paid Media", "Instacart"],
  SEO: ["SEO"],
  Amazon: ["Amazon (1O8)"],
  Email: ["Email Marketing"],
  "Organic Social": ["Organic Social"],
  "Web Design": ["Website Design"],
  "Web Dev": ["Website"],
  Creative: ["Photo/Video"],
  "Creative Photo": ["Photo/Video"],
  Branding: ["Brand"],
  Content: ["Blogs"],
  Strategy: ["Strategy"],
};

export type ClientPrefill = {
  clientName: string;
  fields: Record<string, string>;
  services: string[];
};

/** Starting values for the New Client form from a won deal. */
export function clientPrefill(
  deal: Pick<OpportunityView, "prospectName" | "website" | "contactName" | "contactEmail" | "services" | "monthlyFee" | "oneTimeFee" | "termMonths" | "quotes">,
): ClientPrefill {
  const retainer = (deal.monthlyFee ?? 0) > 0;
  const accepted = deal.quotes.find((q) => q.status === "Accepted") ?? deal.quotes[0];
  const fields: Record<string, string> = {
    BrandName: deal.prospectName,
    RetainerType: retainer ? "Retainer" : deal.oneTimeFee ? "Project" : "",
    SOW: retainer ? "Retainer" : deal.oneTimeFee ? "Project" : "",
    Term: deal.termMonths ? `${deal.termMonths} months` : "",
    BrandURL: deal.website ?? "",
    SOWURL: accepted?.url ?? "",
    ClientContactName1: deal.contactName ?? "",
    ClientContactEmail1: deal.contactEmail ?? "",
  };
  const services = [...new Set(deal.services.flatMap((s) => SERVICE_MAP[s] ?? ((AAC_SERVICES as readonly string[]).includes(s) ? [s] : [])))];
  return { clientName: deal.prospectName, fields: Object.fromEntries(Object.entries(fields).filter(([, v]) => v)), services };
}

/** 1o8's own client code: never suggested as the client of a quote (internal quotes say "1o8"). */
const INTERNAL_CODE = "1O8";

/**
 * The existing client a Quotient quote is most likely for: by contact email,
 * then email domain, then company name, then a client name inside the quote
 * title ("All in Meals 1 Day Shoot"). One clear answer or null.
 */
export function quoteClientMatch(
  q: { companyName: string | null; forName: string | null; contactEmail: string | null; title: string | null },
  clients: ClientRow[],
): ClientMatch | null {
  const pool = clients.filter((c) => c.clientIdCode.toUpperCase() !== INTERNAL_CODE);
  const one = (ms: ClientMatch[]) => (ms.length === 1 ? ms[0] : null);
  const byContact = matchClients({ prospectName: "", website: null, contactEmail: q.contactEmail, otherEmails: [] }, pool);
  const hit = one(byContact.filter((m) => m.reason === "email")) ?? one(byContact.filter((m) => m.reason === "domain"));
  if (hit) return hit;
  for (const name of [q.companyName, q.forName, q.title]) {
    if (!name) continue;
    const m = one(matchClients({ prospectName: name, website: null, contactEmail: null, otherEmails: [] }, pool));
    if (m) return m;
  }
  return null;
}

/** The client's current scope: its most recently accepted quote that isn't declined. */
export function currentScope<T extends { acceptedAt: string | null; status: string | null }>(quotes: T[]): T | null {
  return (
    quotes
      .filter((q) => q.acceptedAt && q.status !== "Declined")
      .sort((a, b) => b.acceptedAt!.localeCompare(a.acceptedAt!))[0] ?? null
  );
}
