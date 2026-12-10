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
  "Creative",
  "Creative Photo",
  "Branding",
  "Production Art",
  "Content",
  "Strategy",
] as const;

/** Service lines that were renamed or merged, old name → current one. */
export const LEGACY_SERVICES: Record<string, string> = {
  "Creative Dev": "Creative",
  Affiliate: "Organic Social",
};
export const canonicalService = (s: string) => LEGACY_SERVICES[s] ?? s;

/** Deal services with old names mapped to current ones, no repeats. */
export const canonicalServices = (list: string[]) => [...new Set(list.map(canonicalService))];

/** Fees per line with old line names folded into current ones. */
export function canonicalServiceFees(fees: ServiceFees): ServiceFees {
  const out: ServiceFees = {};
  for (const [k, v] of Object.entries(fees)) {
    const key = canonicalService(k);
    const prev = out[key];
    const add = (a: number | null | undefined, b: number | null | undefined) => (a == null && b == null ? null : (a ?? 0) + (b ?? 0));
    out[key] = prev ? { monthly: add(prev.monthly, v.monthly), oneTime: add(prev.oneTime, v.oneTime) } : v;
  }
  return out;
}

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
  // $ per service line (for resource planning); lines left out share what's left of the deal's fees.
  serviceFees: z
    .record(
      z.string().trim().min(1).max(60),
      z.object({
        monthly: z.number().min(0).max(100_000_000).nullable(),
        oneTime: z.number().min(0).max(100_000_000).nullable(),
      }),
    )
    .default({}),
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
  serviceFees: ServiceFees;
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
  /** The latest entry in the deal's log: when, by whom, what. */
  lastActivity: { at: string; by: string | null; summary: string } | null;
  /** Contract and first onboarding steps; all must be done before the deal is Won. */
  checklist: ChecklistItem[];
};

export type ServiceFees = Record<string, { monthly: number | null; oneTime: number | null }>;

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
  /** What Claude read from the quote: fee concepts (null = not read yet). */
  scope: {
    source: string;
    extractedAt: string;
    termMonths: number | null;
    quoteTotal: number | null;
    concepts: { concept: string; amount: number; billing: "one_time" | "recurring"; period: string | null }[];
    excluded: { label: string; amount: number | null; reason: string }[];
    notes: string | null;
  } | null;
  /** Quotient's webhook sent this quote's items, so Claude can read it without a paste. */
  hasWebhookItems: boolean;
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

// ─── Service lines (resource planning) ───────────────────────────────

export type ServiceSplit = { service: string; monthly: number; oneTime: number; estimated: boolean };

/**
 * A deal's fees per service line. Lines with an amount set keep it; the rest
 * share what's left of the deal's fees equally (marked estimated). A deal with
 * no service line counts under "Unassigned".
 */
export function splitByService(
  d: Pick<OpportunityView, "services" | "serviceFees" | "monthlyFee" | "oneTimeFee">,
): ServiceSplit[] {
  const lines = d.services.length ? d.services : ["Unassigned"];
  const fees = d.serviceFees ?? {};
  const out: ServiceSplit[] = [];
  for (const kind of ["monthly", "oneTime"] as const) {
    const total = (kind === "monthly" ? d.monthlyFee : d.oneTimeFee) ?? 0;
    const set = lines.filter((l) => fees[l]?.[kind] != null);
    const rest = lines.filter((l) => fees[l]?.[kind] == null);
    const left = Math.max(0, total - set.reduce((a, l) => a + (fees[l]![kind] ?? 0), 0));
    for (const l of lines) {
      let row = out.find((r) => r.service === l);
      if (!row) out.push((row = { service: l, monthly: 0, oneTime: 0, estimated: false }));
      if (fees[l]?.[kind] != null) row[kind] = fees[l]![kind]!;
      else if (rest.length) {
        row[kind] = left / rest.length;
        if (left > 0 && lines.length > 1) row.estimated = true;
      }
    }
  }
  return out;
}

export type ServicePipelineRow = {
  service: string;
  deals: number;
  monthly: number;
  oneTime: number;
  firstYear: number;
  weightedFirstYear: number;
  /** Part of this line's value split equally because no per-line amount was set. */
  estimatedShare: number;
};

/** Open pipeline per service line: what is coming, so the team can plan people. Biggest weighted first. */
export function pipelineByService(
  opps: Pick<
    OpportunityView,
    "stage" | "services" | "serviceFees" | "monthlyFee" | "oneTimeFee" | "termMonths" | "probabilityOverride"
  >[],
): ServicePipelineRow[] {
  const rows = new Map<string, ServicePipelineRow & { estFy: number }>();
  for (const o of opps) {
    if (!isOpenStage(o.stage)) continue;
    const p = dealProbability(o);
    for (const sp of splitByService(o)) {
      const fy = firstYearValue({ monthlyFee: sp.monthly, oneTimeFee: sp.oneTime, termMonths: o.termMonths }) ?? 0;
      const r =
        rows.get(sp.service) ??
        { service: sp.service, deals: 0, monthly: 0, oneTime: 0, firstYear: 0, weightedFirstYear: 0, estimatedShare: 0, estFy: 0 };
      r.deals += 1;
      r.monthly += sp.monthly;
      r.oneTime += sp.oneTime;
      r.firstYear += fy;
      r.weightedFirstYear += fy * p;
      if (sp.estimated) r.estFy += fy;
      rows.set(sp.service, r);
    }
  }
  return [...rows.values()]
    .map(({ estFy, ...r }) => ({
      ...r,
      monthly: Math.round(r.monthly),
      oneTime: Math.round(r.oneTime),
      firstYear: Math.round(r.firstYear),
      weightedFirstYear: Math.round(r.weightedFirstYear),
      estimatedShare: r.firstYear ? estFy / r.firstYear : 0,
    }))
    .sort((a, b) => b.weightedFirstYear - a.weightedFirstYear);
}

// ─── Activity log ────────────────────────────────────────────────────

/** Fields whose changes go in the deal's log, with the label people see. */
export const LOGGED_FIELDS: Record<string, string> = {
  prospectName: "Company",
  ownerId: "Owner",
  contactName: "Contact",
  contactEmail: "Contact email",
  services: "Service lines",
  serviceFees: "Fees per service line",
  scopeCategory: "Scope category",
  monthlyFee: "Monthly fee",
  oneTimeFee: "One-time fee",
  termMonths: "Term",
  valueSource: "Value source",
  probabilityOverride: "Probability",
  lastTouchDate: "Last touch",
  nextStep: "Next step",
  nextStepDate: "Next step date",
  revisitDate: "Revisit on",
  quoteNumbers: "Quote numbers",
  clientIdCode: "Client",
  notes: "Notes",
  lostCategory: "Lost reason",
  lostReason: "What happened",
};

export type ActivityChange = { field: string; label: string; from: string; to: string };

const NUMERIC = new Set(["monthlyFee", "oneTimeFee", "termMonths", "probabilityOverride"]);
const plain = (field: string, v: unknown): string => {
  if (v == null || v === "") return "";
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "object") return JSON.stringify(v);
  if (NUMERIC.has(field)) return String(Number(v));
  return String(v).trim();
};

/** What an edit changes, field by field (stage is logged on its own). */
export function changedFields(before: Record<string, unknown>, set: Record<string, unknown>): ActivityChange[] {
  const out: ActivityChange[] = [];
  for (const [field, label] of Object.entries(LOGGED_FIELDS)) {
    if (!(field in set)) continue;
    const from = plain(field, before[field]);
    const to = plain(field, set[field]);
    if (field === "serviceFees" && (from === "{}" ? "" : from) === (to === "{}" ? "" : to)) continue;
    if (from !== to) out.push({ field, label, from, to });
  }
  return out;
}

/** One line for an entry: "Proposal sent → Contract sent: <note>" or "Next step, Monthly fee". */
export function activitySummary(a: { kind: string; fromStage: string | null; toStage: string | null; note: string | null; changes: ActivityChange[] }) {
  if (a.kind === "created") return "Deal created";
  if (a.kind === "stage")
    return `${a.fromStage ? stageLabel(a.fromStage) : "?"} → ${stageLabel(a.toStage ?? "")}${a.note ? `: ${a.note}` : ""}`;
  if (!a.changes.length && a.note) return a.note;
  return `Updated ${a.changes.map((c) => c.label).join(", ")}`;
}


// ─── Close checklist (Contract sent → Won) ───────────────────────────

/** The hand-ticked part of the checklist, stored on the deal. */
export type CloseChecklist = {
  contractSent?: { at: string; by: string | null } | null;
  contractSigned?: { at: string; by: string | null } | null;
  /** The accepted quote is the signed agreement: no separate contract. */
  contractNotNeeded?: { at: string; by: string | null } | null;
};
export const MANUAL_CHECKLIST_KEYS = ["contractSent", "contractSigned", "contractNotNeeded"] as const;
export type ManualChecklistKey = (typeof MANUAL_CHECKLIST_KEYS)[number];

export type ChecklistItem = {
  key: string;
  label: string;
  done: boolean;
  /** Ticked by hand on the deal; the others follow the client's onboarding. */
  manual: boolean;
  hint?: string;
};

/** Client onboarding steps that must be done before Won. */
export const CHECKLIST_ONBOARDING_STEPS: { key: string; label: string }[] = [
  { key: "assign_team", label: "Team assigned" },
  { key: "setup_asana", label: "Asana project set up" },
  { key: "drive_folders", label: "Drive folders created" },
];

/**
 * What must be done before a deal is Won: the contract (sent and signed, or
 * not needed because the accepted quote is the agreement), the client in the
 * hub, and its first onboarding steps.
 */
export function closeChecklist(
  d: { clientIdCode: string | null; closeChecklist: CloseChecklist | null | undefined },
  completedSteps: ReadonlySet<string>,
): ChecklistItem[] {
  const c = d.closeChecklist ?? {};
  const noContract = !!c.contractNotNeeded;
  return [
    {
      key: "contractSent",
      label: "Contract sent",
      done: noContract || !!c.contractSent,
      manual: true,
      hint: noContract ? "Not needed: the accepted quote is the agreement" : undefined,
    },
    {
      key: "contractSigned",
      label: "Contract signed",
      done: noContract || !!c.contractSigned,
      manual: true,
      hint: noContract ? "Not needed: the accepted quote is the agreement" : undefined,
    },
    {
      key: "client",
      label: "Client created in the hub",
      done: !!d.clientIdCode,
      manual: false,
      hint: d.clientIdCode ? d.clientIdCode : "Create or link the client below",
    },
    ...CHECKLIST_ONBOARDING_STEPS.map((s) => ({
      key: s.key,
      label: s.label,
      done: !!d.clientIdCode && completedSteps.has(s.key),
      manual: false,
      hint: d.clientIdCode ? "From the client's onboarding" : "Needs the client first",
    })),
  ];
}

export const checklistMissing = (items: ChecklistItem[]) => items.filter((i) => !i.done);
