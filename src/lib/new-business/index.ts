import { z } from "zod";
import { isEditorOrAbove } from "@/lib/roles";

/**
 * New Business pipeline. Pure: shared by the API, the board, the sheet import,
 * Quotient and Hours. Plan: docs/superpowers/specs/2026-11-30-new-business-v2-plan.md
 *
 * Funnel: Lead → Capability meet → Audit / discovery → Proposal sent →
 * Contract sent, then Won / Lost / On hold. Probability belongs to the stage;
 * a deal may override it (shown as an override).
 */
export const NEW_BUSINESS_SECTION = "new-business";

export const OPEN_STAGES = [
  {
    id: "lead",
    label: "Lead",
    probability: 0.1,
    exit: "Contact and unit known",
  },
  {
    id: "capability_meet",
    label: "Capability meet",
    probability: 0.25,
    exit: "Meeting held",
  },
  {
    id: "discovery",
    label: "Audit / discovery",
    probability: 0.4,
    exit: "Audit or brief delivered",
  },
  {
    id: "proposal_sent",
    label: "Proposal sent",
    probability: 0.5,
    exit: "Quote or proposal sent, value set",
  },
  {
    id: "contract_sent",
    label: "Contract sent",
    probability: 0.75,
    exit: "Contract or SOW out",
  },
] as const;
export const CLOSED_STAGES = [
  { id: "won", label: "Won", probability: 1, exit: "Signed or quote accepted" },
  { id: "lost", label: "Lost", probability: 0, exit: "Lost reason set" },
  { id: "on_hold", label: "On hold", probability: 0, exit: "Revisit date set" },
] as const;
export const STAGES = [...OPEN_STAGES, ...CLOSED_STAGES];
export type StageId = (typeof STAGES)[number]["id"];
export const STAGE_IDS = STAGES.map((s) => s.id) as [StageId, ...StageId[]];

/** Stage ids from the beta board, still in older rows and history. */
const LEGACY_STAGES: Record<string, StageId> = {
  contact: "lead",
  first_meeting: "capability_meet",
  building_pitch: "discovery",
  pitch_presented: "proposal_sent",
  quote_sent: "proposal_sent",
};
export const normalizeStage = (id: string | null | undefined): StageId =>
  (STAGE_IDS as string[]).includes(id ?? "")
    ? (id as StageId)
    : (LEGACY_STAGES[id ?? ""] ?? "lead");

export const stageLabel = (id: string) =>
  STAGES.find((s) => s.id === normalizeStage(id))?.label ?? id;
export const stageProbability = (id: string) =>
  STAGES.find((s) => s.id === normalizeStage(id))?.probability ?? 0;
export const isOpenStage = (id: string) =>
  OPEN_STAGES.some((s) => s.id === normalizeStage(id));
/** Won and lost close the deal; on hold stays out of the funnel without closing it. */
export const isClosedStage = (id: string) => id === "won" || id === "lost";

export const BUSINESS_UNITS = [
  "1O8",
  "Heart Creative",
  "Market Foundry",
] as const;
export type BusinessUnit = (typeof BUSINESS_UNITS)[number];

/** Lead sources (the sheet's list). Legacy beta ids map onto them. */
export const SOURCES = [
  { id: "referral", label: "Referral" },
  { id: "past_client", label: "Past client" },
  { id: "partner", label: "Partner network" },
  { id: "inbound", label: "SEO / Inbound" },
  { id: "linkedin", label: "LinkedIn outreach" },
  { id: "cold_email", label: "Cold email" },
  { id: "trade_show", label: "Trade show" },
  { id: "internal", label: "Internal" },
  { id: "other", label: "Other" },
] as const;
const LEGACY_SOURCES: Record<string, string> = {
  outbound: "cold_email",
  event: "trade_show",
  upsell: "past_client",
};
export const normalizeSource = (id: string | null | undefined) =>
  id ? (LEGACY_SOURCES[id] ?? id) : null;
export const sourceLabel = (id: string | null | undefined) =>
  SOURCES.find((s) => s.id === normalizeSource(id))?.label ?? id ?? "";

/** Project types (the sheet's list). Older beta services stay readable. */
export const SERVICES = [
  "Paid Media",
  "Retail Media",
  "SEO",
  "Amazon",
  "Email",
  "Organic Social",
  "Web Design",
  "Web Dev",
  "Creative Dev",
  "Branding",
  "Production Art",
  "Affiliate",
  "Content",
  "Strategy",
] as const;

export const SCOPE_CATEGORIES = [
  "A 75K",
  "B 50K+",
  "C 30K",
  "D 15K",
  "E",
  "Projects",
  "Upsell",
] as const;

export const INDUSTRIES = [
  "Food",
  "Beverage",
  "Apparel / Fashion",
  "Toys",
  "Pets",
  "Supplements",
  "Beauty",
  "Housewares",
  "Consumer Electronics",
  "Consumer Goods",
  "Outdoor",
  "Restaurant",
  "Hospitality",
  "B2B",
  "Manufacturing",
  "Packaging",
  "Logistics",
  "Technology",
  "Ecommerce",
  "Health",
  "Education",
  "Nonprofit",
  "Agency",
  "Private Equity",
  "Other",
] as const;

/** Where the deal's number comes from, so an estimate never passes for a quote. */
export const VALUE_SOURCES = [
  { id: "quote", label: "Quote" },
  { id: "verbal", label: "Verbal / range" },
  { id: "default", label: "Default estimate" },
  { id: "none", label: "No value yet" },
] as const;
export type ValueSource = (typeof VALUE_SOURCES)[number]["id"];

export const LOST_REASONS = [
  { id: "price", label: "Price" },
  { id: "timing", label: "Timing" },
  { id: "chose_other", label: "Chose another agency" },
  { id: "no_budget", label: "No budget" },
  { id: "not_fit", label: "Not a fit" },
  { id: "went_quiet", label: "Went quiet" },
  { id: "we_declined", label: "We declined" },
] as const;
export const lostReasonLabel = (id: string | null | undefined) =>
  LOST_REASONS.find((r) => r.id === id)?.label ?? id ?? "";

/**
 * Hours project number of a pitch, logged under the 1O8 client: 1O87 + 4
 * digits (1O870001…). The 1O89xxxx range holds the fixed internal codes.
 */
export const PITCH_NUMBER_PREFIX = "1O87";
export const pitchProjectNumber = (seq: number) =>
  `${PITCH_NUMBER_PREFIX}${String(seq).padStart(4, "0")}`;
export const isPitchProjectNumber = (projectNumber: string) =>
  /^1O87\d{4}$/.test(projectNumber.toUpperCase());

/**
 * Who sees and edits the pipeline: owners always; super admins, admins and
 * editors only with the "new-business" section checked in Admin → Users.
 * Logging hours to a pitch needs none of this (any staff member can).
 */
export function canUseNewBusiness(
  role: string | null | undefined,
  allowedSections: readonly string[] | null | undefined,
): boolean {
  if (role === "owner") return true;
  return (
    isEditorOrAbove(role) &&
    (allowedSections ?? []).includes(NEW_BUSINESS_SECTION)
  );
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);
const optionalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date")
  .nullish()
  .or(z.literal(""))
  .transform((v) => v || null);
const optionalMoney = z.coerce
  .number()
  .min(0, "Value can't be negative")
  .max(100_000_000)
  .nullish()
  .transform((v) => (v == null || Number.isNaN(v) ? null : v));
const optionalEnum = (ids: readonly string[]) =>
  z
    .enum(ids as [string, ...string[]])
    .nullish()
    .or(z.literal(""))
    .transform((v) => v || null);

export const opportunitySchema = z.object({
  prospectName: z.string().trim().min(1, "Company is required").max(255),
  businessUnit: z.enum(BUSINESS_UNITS).default("1O8"),
  website: optionalText(500),
  industry: optionalText(80),
  contactName: optionalText(255),
  contactTitle: optionalText(255),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email("Invalid contact email")
    .nullish()
    .or(z.literal(""))
    .transform((v) => v || null),
  otherEmails: z
    .array(z.string().trim().toLowerCase().email())
    .max(10)
    .default([]),
  contactPhone: optionalText(60),
  ownerId: z
    .string()
    .uuid()
    .nullish()
    .or(z.literal(""))
    .transform((v) => v || null),
  source: optionalEnum(SOURCES.map((s) => s.id)),
  referredBy: optionalText(255),
  services: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  scopeCategory: optionalText(40),
  monthlyFee: optionalMoney,
  oneTimeFee: optionalMoney,
  termMonths: z.coerce
    .number()
    .int()
    .min(1)
    .max(120)
    .nullish()
    .transform((v) => (v == null || Number.isNaN(v) ? null : v)),
  valueSource: z
    .enum(VALUE_SOURCES.map((v) => v.id) as [ValueSource, ...ValueSource[]])
    .default("none"),
  valueBasis: optionalText(1000),
  probabilityOverride: z.coerce
    .number()
    .min(0)
    .max(1)
    .nullish()
    .transform((v) => (v == null || Number.isNaN(v) ? null : v)),
  stage: z.enum(STAGE_IDS).default("lead"),
  lastTouchDate: optionalDate,
  nextStep: optionalText(1000),
  nextStepDate: optionalDate,
  revisitDate: optionalDate,
  quoteNumbers: z
    .array(
      z
        .string()
        .trim()
        .regex(/^\d{1,8}$/, "Quote numbers are digits only"),
    )
    .max(20)
    .default([]),
  streakUrl: optionalText(1000),
  asanaUrl: optionalText(500),
  clientIdCode: optionalText(50),
  notes: optionalText(10000),
  lostCategory: optionalEnum(LOST_REASONS.map((r) => r.id)),
  lostReason: optionalText(1000),
});
export type OpportunityInput = z.input<typeof opportunitySchema>;
export type OpportunityValues = z.output<typeof opportunitySchema>;

/** What the API returns for the board and list. */
export type OpportunityView = {
  id: string;
  seq: number;
  projectNumber: string;
  prospectName: string;
  businessUnit: BusinessUnit;
  website: string | null;
  industry: string | null;
  contactName: string | null;
  contactTitle: string | null;
  contactEmail: string | null;
  otherEmails: string[];
  contactPhone: string | null;
  ownerId: string | null;
  ownerName: string | null;
  source: string | null;
  referredBy: string | null;
  services: string[];
  scopeCategory: string | null;
  monthlyFee: number | null;
  oneTimeFee: number | null;
  termMonths: number | null;
  valueSource: ValueSource;
  valueBasis: string | null;
  probabilityOverride: number | null;
  probability: number;
  firstYearValue: number | null;
  weightedValue: number | null;
  stage: StageId;
  stageChangedAt: string;
  lastTouchDate: string | null;
  nextStep: string | null;
  nextStepDate: string | null;
  revisitDate: string | null;
  quoteNumbers: string[];
  streakUrl: string | null;
  asanaUrl: string | null;
  clientIdCode: string | null;
  notes: string | null;
  lostCategory: string | null;
  lostReason: string | null;
  closedAt: string | null;
  createdAt: string;
  hours: number;
  people: number;
  quotes: QuoteSummary[];
};

export type QuoteSummary = {
  id: string;
  quoteNumber: string;
  title: string | null;
  status: string | null;
  url: string | null;
  monthlyTotal: number | null;
  oneTimeTotal: number | null;
  total: number | null;
  views: number;
  lastEvent: string | null;
  lastEventAt: string | null;
  sentAt: string | null;
  acceptedAt: string | null;
  validUntil: string | null;
};

/** The deal's probability: its override, else its stage's. */
export const dealProbability = (d: {
  stage: string;
  probabilityOverride: number | null;
}) =>
  d.probabilityOverride != null && isOpenStage(d.stage)
    ? d.probabilityOverride
    : stageProbability(d.stage);

/**
 * First-year value: the monthly fee for the term (12 months at most, all 12 if
 * no term is set) plus the one-time fee. Null when neither fee is known.
 */
export function firstYearValue(d: {
  monthlyFee: number | null;
  oneTimeFee: number | null;
  termMonths: number | null;
}): number | null {
  if (d.monthlyFee == null && d.oneTimeFee == null) return null;
  const months = Math.min(d.termMonths ?? 12, 12);
  return (d.monthlyFee ?? 0) * months + (d.oneTimeFee ?? 0);
}

/** Open-pipeline totals: monthly and one-time kept apart, plus first-year value and its weighted share. */
export function pipelineTotals(
  opps: Pick<
    OpportunityView,
    | "stage"
    | "monthlyFee"
    | "oneTimeFee"
    | "termMonths"
    | "probabilityOverride"
    | "valueSource"
  >[],
) {
  const t = {
    count: 0,
    monthly: 0,
    weightedMonthly: 0,
    oneTime: 0,
    firstYear: 0,
    weightedFirstYear: 0,
    noValue: 0,
    estimates: 0,
  };
  for (const o of opps) {
    if (!isOpenStage(o.stage)) continue;
    t.count++;
    const p = dealProbability(o);
    const fy = firstYearValue(o);
    if (fy == null) {
      t.noValue++;
      continue;
    }
    if (o.valueSource === "default") t.estimates++;
    t.monthly += o.monthlyFee ?? 0;
    t.weightedMonthly += (o.monthlyFee ?? 0) * p;
    t.oneTime += o.oneTimeFee ?? 0;
    t.firstYear += fy;
    t.weightedFirstYear += fy * p;
  }
  return t;
}
