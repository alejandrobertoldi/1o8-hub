/**
 * Import of Aalap's "New Business Prospect Tracker" (Prospects tab, downloaded
 * as CSV). Pure: turns each sheet row into deal values, with the reasons for
 * anything it inferred, so the dry run can be checked before saving.
 * Re-running updates the same deals (key "sheet:<company>").
 */
import {
  BUSINESS_UNITS,
  OPEN_STAGES,
  SOURCES,
  opportunitySchema,
  type BusinessUnit,
  type OpportunityValues,
  type StageId,
  type ValueSource,
} from ".";
import { parseCsv, toAmount } from "./quotient";

export type SheetOwner = { id: string; name: string };

export type ImportRow = {
  rowNumber: number;
  key: string;
  company: string;
  unit: string;
  values: OpportunityValues | null;
  createdAt: string | null;
  sheetStage: string;
  skipped: string | null;
  warnings: string[];
};

const HEADERS = {
  dateAdded: "Date Added",
  unit: "Business Unit",
  company: "Company",
  contact: "Contact Name",
  title: "Title",
  email: "Email",
  phone: "Phone",
  website: "Website / LinkedIn",
  industry: "Industry",
  leadSource: "Lead Source",
  referredBy: "Referred By",
  owner: "Owner",
  stage: "Stage",
  projectType: "Project Type",
  scope: "Scope Category",
  fee: "Est. Monthly Fee ($)",
  probability: "Probability",
  lastTouch: "Last Touch",
  nextStep: "Next Step",
  nextStepDate: "Next Step Date",
  streak: "Streak Box Link",
  notes: "Notes",
  basis: "Estimate Basis",
} as const;

/** The sheet's own stage probabilities: a row that differs from them was set by hand and is kept as an override. */
const SHEET_STAGE_DEFAULT: Record<string, number> = {
  lead: 0.25,
  capabilitymeet: 0.25,
  auditrequested: 0.5,
  auditinprocess: 0.5,
  pitchedcontractsent: 0.5,
};

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export const importKeyOf = (company: string) =>
  `sheet:${company.toLowerCase().replace(/\s+/g, " ").trim()}`;

/** "09/15/2026" or "12/1/2026" → "2026-09-15" */
export function sheetDate(v: string | null | undefined): string | null {
  const m = (v ?? "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m)
    return /^\d{4}-\d{2}-\d{2}$/.test((v ?? "").trim()) ? v!.trim() : null;
  return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
/** "revisit May 2027" → "2027-05-01" */
function revisitFrom(text: string): string | null {
  const m = text.match(
    /revisit\s+(?:early\s+|mid\s+|late\s+)?([a-z]+)\s+(\d{4})/i,
  );
  const month = m
    ? MONTHS.findIndex((x) => x.startsWith(m[1].toLowerCase().slice(0, 3)))
    : -1;
  return m && month >= 0
    ? `${m[2]}-${String(month + 1).padStart(2, "0")}-01`
    : null;
}

export function mapStage(
  sheetStage: string,
  text: string,
): { stage: StageId; lostCategory: string | null } | null {
  switch (key(sheetStage)) {
    case "lead":
      return { stage: "lead", lostCategory: null };
    case "capabilitymeet":
      return { stage: "capability_meet", lostCategory: null };
    case "auditrequested":
    case "auditinprocess":
      return { stage: "discovery", lostCategory: null };
    case "pitchedcontractsent":
      return {
        stage: /contract sent|\bMSA\b|SOW (was )?signed/i.test(text)
          ? "contract_sent"
          : "proposal_sent",
        lostCategory: null,
      };
    case "closedwon":
      return { stage: "won", lostCategory: null };
    case "closedlost":
      return { stage: "lost", lostCategory: lostCategoryFrom(text) };
    case "declined":
      return { stage: "lost", lostCategory: "we_declined" };
    case "lapsed":
      return { stage: "on_hold", lostCategory: null };
    default:
      return null;
  }
}

export function lostCategoryFrom(text: string): string | null {
  if (/another agency|consolidat|went with|chose/i.test(text))
    return "chose_other";
  if (/over budget|too expensive|price/i.test(text)) return "price";
  if (/no budget/i.test(text)) return "no_budget";
  if (/timing|next round|new year|not now/i.test(text)) return "timing";
  if (/not a fit|outside/i.test(text)) return "not_fit";
  if (/no reply|went quiet|ghost/i.test(text)) return "went_quiet";
  return null;
}

/** Where the sheet's number came from, read from its "Estimate Basis" note. */
export function valueSourceFrom(
  basis: string,
  hasValue: boolean,
  hasQuoteNumber = false,
): ValueSource {
  if (!hasValue) return "none";
  if (/default/i.test(basis)) return "default";
  if (/not a quote|range|budget estimate|indicative|low end/i.test(basis))
    return "verbal";
  if (
    hasQuoteNumber ||
    /quote|quotient|accepted|proposal|option a|signed|scoreboard/i.test(basis)
  )
    return "quote";
  return "verbal";
}

/** "$29,600 one-time / 6 = $4,933" → 29600; "product photography from $5K one-time" → 5000 */
export function oneTimeFrom(basis: string): number | null {
  const m = basis.match(/\$\s?([\d,.]+)\s?(k)?\s+one-time/i);
  if (!m) return null;
  const n = toAmount(m[1]);
  return n == null ? null : m[2] ? n * 1000 : n;
}

/** "#552", "Quote #483", "Quotient #554" → ["552", "483", "554"] */
export const quoteNumbersFrom = (text: string) => [
  ...new Set(
    [...text.matchAll(/#\s?(\d{3,6})\b/g)].map((m) => String(Number(m[1]))),
  ),
];

const SOURCE_BY_LABEL: Record<string, string> = {
  referral: "referral",
  pastclient: "past_client",
  partnernetwork: "partner",
  seoinbound: "inbound",
  linkedinoutreach: "linkedin",
  coldemail: "cold_email",
  tradeshow: "trade_show",
  internal: "internal",
  other: "other",
};

function ownerFor(name: string, owners: SheetOwner[]): SheetOwner | null {
  const n = name.trim().toLowerCase();
  if (!n) return null;
  const hits = owners.filter((o) => {
    const full = o.name.toLowerCase();
    return full === n || full.split(/\s+/)[0] === n;
  });
  return hits.length === 1 ? hits[0] : null;
}

/** Rows of the Prospects tab, mapped. `units` limits which business units are imported (default: 1O8 only). */
export function mapProspects(
  csv: string,
  owners: SheetOwner[],
  units: readonly string[] = ["1O8"],
): { rows: ImportRow[]; missingHeaders: string[] } {
  const grid = parseCsv(csv);
  const headIx = grid.findIndex((r) =>
    r.some((c) => c.trim() === HEADERS.company),
  );
  if (headIx < 0) return { rows: [], missingHeaders: [HEADERS.company] };
  const head = grid[headIx].map((h) => key(h));
  const ix = Object.fromEntries(
    Object.entries(HEADERS).map(([k, label]) => [
      k,
      head.findIndex(
        (h) =>
          h === key(label) || (k === "basis" && h.startsWith("estimatebasis")),
      ),
    ]),
  ) as Record<keyof typeof HEADERS, number>;
  const missingHeaders = (["unit", "company", "stage", "fee"] as const)
    .filter((k) => ix[k] < 0)
    .map((k) => HEADERS[k]);
  if (missingHeaders.length) return { rows: [], missingHeaders };

  const seen = new Map<string, number>();
  const rows: ImportRow[] = [];
  grid.slice(headIx + 1).forEach((r, i) => {
    const get = (k: keyof typeof HEADERS) =>
      ix[k] >= 0 ? (r[ix[k]] ?? "").trim() : "";
    const company = get("company");
    if (!company) return;
    const rowNumber = headIx + i + 2;
    let k = importKeyOf(company);
    const dup = (seen.get(k) ?? 0) + 1;
    seen.set(k, dup);
    if (dup > 1) k = `${k} #${dup}`;
    const unit = get("unit");
    const sheetStage = get("stage");
    const base = {
      rowNumber,
      key: k,
      company,
      unit,
      sheetStage,
      createdAt: sheetDate(get("dateAdded")),
      values: null,
      warnings: [] as string[],
    };

    if (!unit)
      return rows.push({ ...base, skipped: "No business unit on the row" });
    if (!units.includes(unit))
      return rows.push({
        ...base,
        skipped: `${unit} deal (only ${units.join(", ")} is imported)`,
      });
    if (!(BUSINESS_UNITS as readonly string[]).includes(unit))
      return rows.push({ ...base, skipped: `Unknown business unit "${unit}"` });

    const warnings: string[] = [];
    const nextStep = get("nextStep");
    const notes = get("notes");
    const basis = get("basis");
    const text = `${nextStep}\n${notes}`;
    const mapped = mapStage(sheetStage, text);
    if (!mapped)
      return rows.push({ ...base, skipped: `Unknown stage "${sheetStage}"` });
    let { stage } = mapped;
    let revisitDate = revisitFrom(text);
    const nextStepDate = sheetDate(get("nextStepDate"));
    if (/^on hold\b/i.test(nextStep) && stage !== "won" && stage !== "lost") {
      stage = "on_hold";
      revisitDate = revisitDate ?? nextStepDate;
      warnings.push(
        `"${sheetStage}" moved to On hold (next step says on hold)`,
      );
    }
    if (mapped.stage === "contract_sent")
      warnings.push(
        "Pitched-Contract Sent → Contract sent (a contract or MSA is mentioned)",
      );

    // Money: a one-time fee is read back out of "$X one-time / 6"; everything else is a monthly fee.
    const fee = toAmount(get("fee"));
    const oneTime = oneTimeFrom(basis);
    const monthlyFee = oneTime != null ? null : fee;
    const pilot = `${text}\n${basis}`.match(
      /(\d{2,3})[- ]day (?:google )?pilot/i,
    );
    const termMonths = pilot
      ? Math.max(1, Math.round(Number(pilot[1]) / 30))
      : null;
    const quoteNumbers = quoteNumbersFrom(`${text}\n${basis}`);
    const valueSource = valueSourceFrom(
      basis,
      fee != null || oneTime != null,
      quoteNumbers.length > 0,
    );

    // Probability: kept only where the sheet differs from its own stage default.
    const p = toAmount(get("probability"));
    const sheetDefault = SHEET_STAGE_DEFAULT[key(sheetStage)];
    const probabilityOverride =
      p != null &&
      sheetDefault != null &&
      OPEN_STAGES.some((s) => s.id === stage) &&
      Math.abs(p / 100 - sheetDefault) > 0.001
        ? p / 100
        : null;
    if (probabilityOverride != null)
      warnings.push(`Probability ${p}% kept as an override`);

    const emails = get("email")
      .split(/[;,\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const valid = emails.filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (valid.length < emails.length)
      warnings.push(
        `Skipped an invalid email: ${emails.filter((e) => !valid.includes(e)).join(", ")}`,
      );
    const phone = get("phone");
    const ownerName = get("owner");
    const owner = ownerFor(ownerName, owners);
    if (ownerName && !owner)
      warnings.push(`Owner "${ownerName}" is not a hub user; left empty`);
    const leadSource = get("leadSource");
    const source = SOURCE_BY_LABEL[key(leadSource)] ?? null;
    if (leadSource && !source)
      warnings.push(`Lead source "${leadSource}" not recognised`);
    const projectType = get("projectType");

    const parsed = opportunitySchema.safeParse({
      prospectName: company,
      businessUnit: unit as BusinessUnit,
      website: get("website") || null,
      industry: get("industry") || null,
      contactName: get("contact") || null,
      contactTitle: get("title") || null,
      contactEmail: valid[0] ?? null,
      otherEmails: valid.slice(1),
      contactPhone: phone && !phone.startsWith("#") ? phone : null,
      ownerId: owner?.id ?? null,
      source: source && SOURCES.some((s) => s.id === source) ? source : null,
      referredBy: get("referredBy") || null,
      services: projectType ? [projectType] : [],
      scopeCategory: get("scope") || null,
      monthlyFee,
      oneTimeFee: oneTime,
      termMonths,
      valueSource,
      valueBasis: basis || null,
      probabilityOverride,
      stage,
      lastTouchDate: sheetDate(get("lastTouch")),
      nextStep: nextStep || null,
      nextStepDate,
      revisitDate,
      quoteNumbers,
      streakUrl: get("streak") || null,
      notes: notes || null,
      lostCategory: stage === "lost" ? mapped.lostCategory : null,
      lostReason: stage === "lost" ? nextStep || null : null,
    });
    if (!parsed.success)
      return rows.push({
        ...base,
        skipped: parsed.error.issues[0].message,
        warnings,
      });
    rows.push({ ...base, values: parsed.data, skipped: null, warnings });
  });
  return { rows, missingHeaders: [] };
}
