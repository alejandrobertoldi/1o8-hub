"use client";

import { QuoteScopeReader } from "./quote-scope-reader";
import { LogQuestion } from "./log-question";
import { useState } from "react";
import { ExternalLink, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  BUSINESS_UNITS,
  CLOSED_STAGES,
  INDUSTRIES,
  LOST_REASONS,
  OPEN_STAGES,
  SCOPE_CATEGORIES,
  SERVICES,
  SOURCES,
  STAGES,
  VALUE_SOURCES,
  firstYearValue,
  stageLabel,
  stageProbability,
  type OpportunityView,
} from "@/lib/new-business";
import { suggestedStage } from "@/lib/new-business/quotient";
import { cn } from "@/lib/utils";
import { hrefOf, money, quoteStatusTone } from "./format";
import { ActivityLog } from "./activity-log";
import { ClientSetupPanel } from "./client-setup-panel";
import { CloseChecklistPanel } from "./close-checklist";

export type Owner = { id: string; name: string; email?: string | null };

type Form = Record<
  | "prospectName"
  | "businessUnit"
  | "website"
  | "industry"
  | "contactName"
  | "contactTitle"
  | "contactEmail"
  | "otherEmails"
  | "contactPhone"
  | "ownerId"
  | "source"
  | "referredBy"
  | "scopeCategory"
  | "monthlyFee"
  | "oneTimeFee"
  | "termMonths"
  | "valueSource"
  | "valueBasis"
  | "probabilityOverride"
  | "stage"
  | "lastTouchDate"
  | "nextStep"
  | "nextStepDate"
  | "revisitDate"
  | "quoteNumbers"
  | "streakUrl"
  | "asanaUrl"
  | "notes"
  | "lostCategory"
  | "lostReason"
  | "stageNote",
  string
> & {
  services: string[];
  /** $ per service line as typed (empty = share the rest equally). */
  serviceFees: Record<string, { monthly: string; oneTime: string }>;
};

const EMPTY: Form = {
  prospectName: "",
  businessUnit: "1O8",
  website: "",
  industry: "",
  contactName: "",
  contactTitle: "",
  contactEmail: "",
  otherEmails: "",
  contactPhone: "",
  ownerId: "",
  source: "",
  referredBy: "",
  services: [],
  scopeCategory: "",
  monthlyFee: "",
  oneTimeFee: "",
  termMonths: "",
  valueSource: "none",
  valueBasis: "",
  probabilityOverride: "",
  stage: "lead",
  lastTouchDate: "",
  nextStep: "",
  nextStepDate: "",
  revisitDate: "",
  quoteNumbers: "",
  streakUrl: "",
  asanaUrl: "",
  notes: "",
  lostCategory: "",
  lostReason: "",
  stageNote: "",
  serviceFees: {},
};

const s = (v: string | number | null | undefined) =>
  v == null ? "" : String(v);
const toForm = (o: OpportunityView): Form => ({
  prospectName: o.prospectName,
  businessUnit: o.businessUnit,
  website: s(o.website),
  industry: s(o.industry),
  contactName: s(o.contactName),
  contactTitle: s(o.contactTitle),
  contactEmail: s(o.contactEmail),
  otherEmails: o.otherEmails.join(", "),
  contactPhone: s(o.contactPhone),
  ownerId: s(o.ownerId),
  source: s(o.source),
  referredBy: s(o.referredBy),
  services: o.services,
  scopeCategory: s(o.scopeCategory),
  monthlyFee: s(o.monthlyFee),
  oneTimeFee: s(o.oneTimeFee),
  termMonths: s(o.termMonths),
  valueSource: o.valueSource,
  valueBasis: s(o.valueBasis),
  probabilityOverride:
    o.probabilityOverride == null
      ? ""
      : String(Math.round(o.probabilityOverride * 100)),
  stage: o.stage,
  lastTouchDate: s(o.lastTouchDate),
  nextStep: s(o.nextStep),
  nextStepDate: s(o.nextStepDate),
  revisitDate: s(o.revisitDate),
  quoteNumbers: o.quoteNumbers.join(", "),
  streakUrl: s(o.streakUrl),
  asanaUrl: s(o.asanaUrl),
  notes: s(o.notes),
  lostCategory: s(o.lostCategory),
  lostReason: s(o.lostReason),
  stageNote: "",
  serviceFees: Object.fromEntries(
    Object.entries(o.serviceFees ?? {}).map(([k, v]) => [k, { monthly: s(v.monthly), oneTime: s(v.oneTime) }]),
  ),
});

const list = (v: string) =>
  v
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter(Boolean);
const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v));

/** The API body for a form. */
export function formBody(f: Form) {
  return {
    ...f,
    otherEmails: list(f.otherEmails).map((e) => e.toLowerCase()),
    quoteNumbers: list(f.quoteNumbers)
      .map((q) => q.replace(/\D/g, ""))
      .filter(Boolean),
    monthlyFee: numOrNull(f.monthlyFee),
    oneTimeFee: numOrNull(f.oneTimeFee),
    termMonths: numOrNull(f.termMonths),
    probabilityOverride:
      f.probabilityOverride.trim() === ""
        ? null
        : Number(f.probabilityOverride) / 100,
    lostCategory: f.stage === "lost" ? f.lostCategory : null,
    lostReason: f.stage === "lost" ? f.lostReason : null,
    stageNote: f.stageNote.trim() || undefined,
    // Only lines still on the deal, and only amounts someone typed.
    serviceFees: Object.fromEntries(
      f.services
        .map((x) => [x, { monthly: numOrNull(f.serviceFees[x]?.monthly ?? ""), oneTime: numOrNull(f.serviceFees[x]?.oneTime ?? "") }] as const)
        .filter(([, v]) => v.monthly != null || v.oneTime != null),
    ),
  };
}

const select =
  "h-9 w-full rounded-md border border-field-border bg-field-bg px-2 text-sm text-field-text shadow-xs";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
      <legend className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

function Field({
  id,
  label,
  wide,
  children,
}: {
  id: string;
  label: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1", wide && "sm:col-span-2")}>
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

export function DealDialog({
  deal,
  owners,
  saving,
  onClose,
  onSave,
  onDelete,
  onUnlinkQuote,
}: {
  deal: OpportunityView | "new" | null;
  owners: Owner[];
  saving: boolean;
  onClose: () => void;
  onSave: (body: ReturnType<typeof formBody>) => void;
  onDelete: (d: OpportunityView) => void;
  onUnlinkQuote: (quoteId: string) => void;
}) {
  // The parent keys this component by deal, so the form starts fresh for each one.
  const [form, setForm] = useState<Form>(() =>
    deal && deal !== "new" ? toForm(deal) : EMPTY,
  );
  const set = (k: keyof Form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggleService = (x: string) =>
    setForm((f) => ({
      ...f,
      services: f.services.includes(x)
        ? f.services.filter((y) => y !== x)
        : [...f.services, x],
    }));
  const existing = deal && deal !== "new" ? deal : null;
  const fy = firstYearValue({
    monthlyFee: numOrNull(form.monthlyFee),
    oneTimeFee: numOrNull(form.oneTimeFee),
    termMonths: numOrNull(form.termMonths),
  });
  const stageMoved = !!existing && form.stage !== existing.stage;
  const [checklist, setChecklist] = useState(existing?.checklist ?? []);
  const showChecklist =
    !!existing && (existing.stage === "contract_sent" || existing.stage === "won" || form.stage === "won");
  const wonBlocked = stageMoved && form.stage === "won" && checklist.some((i) => !i.done);
  const latest = existing?.quotes[0];
  const suggestion =
    existing && latest
      ? suggestedStage(latest.lastEvent, existing.stage)
      : null;
  const serviceOptions = [
    ...SERVICES,
    ...form.services.filter(
      (x) => !(SERVICES as readonly string[]).includes(x),
    ),
  ];

  return (
    <Dialog open={deal !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {deal === "new" ? "Add deal" : form.prospectName || "Deal"}
          </DialogTitle>
          <DialogDescription>
            {existing
              ? `Hours project number ${existing.projectNumber} (client 1O8) · ${existing.hours} h logged by ${existing.people} ${existing.people === 1 ? "person" : "people"}`
              : "It gets a project number for Hours as soon as it is saved."}
          </DialogDescription>
        </DialogHeader>

        {/* Stage first: it is what this module tracks. */}
        <div className="space-y-3 rounded-xl border-2 border-brand/50 bg-brand/5 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Deal stage</p>
            <p className="text-xs text-muted-foreground">
              {stageMoved && <span className="mr-2 font-semibold text-foreground">Was {stageLabel(existing!.stage)}</span>}
              To move on: {STAGES.find((x) => x.id === form.stage)?.exit}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {OPEN_STAGES.map((x, i) => {
              const at = OPEN_STAGES.findIndex((y) => y.id === form.stage);
              const current = x.id === form.stage;
              return (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, stage: x.id }))}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                    current
                      ? "border-brand bg-brand text-brand-foreground shadow-sm"
                      : at >= 0 && i < at
                        ? "border-brand/40 bg-brand/15 text-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {x.label}
                  <span className="ml-1 text-[11px] opacity-70">{Math.round(x.probability * 100)}%</span>
                </button>
              );
            })}
            <span className="mx-1 h-6 w-px bg-border" aria-hidden />
            {CLOSED_STAGES.map((x) => {
              const current = x.id === form.stage;
              const tone =
                x.id === "won"
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : x.id === "lost"
                    ? "border-red-600 bg-red-600 text-white"
                    : "border-slate-500 bg-slate-500 text-white";
              return (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, stage: x.id }))}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                    current ? tone : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {x.label}
                </button>
              );
            })}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {wonBlocked && (
              <p className="text-sm font-semibold text-red-500 sm:col-span-2">
                Won is locked until the close checklist at the top is done. Missing:{" "}
                {checklist.filter((i) => !i.done).map((i) => i.label).join(", ")}.
              </p>
            )}
            {stageMoved && (
              <Field
                id="nb-stage-note"
                label={`What happened, and why it moves from ${stageLabel(existing!.stage)} to ${stageLabel(form.stage)}`}
                wide
              >
                <Textarea
                  id="nb-stage-note"
                  required
                  rows={2}
                  value={form.stageNote}
                  onChange={set("stageNote")}
                  placeholder="e.g. Discovery call went well; they asked for a proposal by Friday"
                />
              </Field>
            )}
            {form.stage === "lost" && (
              <>
                <Field id="nb-lostcat" label="Lost reason">
                  <select
                    id="nb-lostcat"
                    value={form.lostCategory}
                    onChange={set("lostCategory")}
                    className={select}
                  >
                    <option value="">Choose…</option>
                    {LOST_REASONS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="nb-lost" label="What happened">
                  <Input
                    id="nb-lost"
                    value={form.lostReason}
                    onChange={set("lostReason")}
                  />
                </Field>
              </>
            )}
          </div>
        </div>

        {showChecklist && (
          <CloseChecklistPanel
            dealId={existing!.id}
            clientIdCode={existing!.clientIdCode}
            items={checklist}
            onChange={setChecklist}
          />
        )}
        {showChecklist && <ClientSetupPanel deal={existing!} />}

        {existing && existing.quotes.length > 0 && (
          <div className="rounded-lg border bg-muted/30 p-3">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Quotient quotes
            </p>
            <ul className="space-y-1.5">
              {existing.quotes.map((q) => (
                <li
                  key={q.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
                >
                  <span className="font-mono font-semibold">
                    #{q.quoteNumber}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {q.title ?? "Untitled"}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      quoteStatusTone(q.status),
                    )}
                  >
                    {q.status}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {q.monthlyTotal != null && `${money(q.monthlyTotal)}/mo`}
                    {q.monthlyTotal != null && q.oneTimeTotal != null && " + "}
                    {q.oneTimeTotal != null &&
                      `${money(q.oneTimeTotal)} one-time`}
                    {q.monthlyTotal == null &&
                      q.oneTimeTotal == null &&
                      q.total != null &&
                      money(q.total)}
                  </span>
                  {q.views > 0 && (
                    <span className="text-xs text-muted-foreground">
                      {q.views} views
                    </span>
                  )}
                  {q.url && (
                    <a
                      href={q.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-brand hover:underline"
                    >
                      Open <ExternalLink className="size-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    className="text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => onUnlinkQuote(q.id)}
                  >
                    Unlink
                  </button>
                  <div className="basis-full">
                    <QuoteScopeReader quote={q} />
                    <LogQuestion quoteId={q.id} />
                  </div>
                </li>
              ))}
            </ul>
            {suggestion && (
              <div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2 text-sm">
                <span>
                  Quote #{latest!.quoteNumber} is{" "}
                  {latest!.status?.toLowerCase()}: move this deal to{" "}
                  <strong>{stageLabel(suggestion)}</strong>?
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setForm((f) => ({ ...f, stage: suggestion }));
                    setTimeout(() => document.getElementById("nb-stage-note")?.focus(), 50);
                  }}
                >
                  Move to {stageLabel(suggestion)}
                </Button>
              </div>
            )}
          </div>
        )}

        <form
          id="nb-form"
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(formBody(form));
          }}
        >
          <Section title="Company">
            <Field id="nb-name" label="Company">
              <Input
                id="nb-name"
                required
                value={form.prospectName}
                onChange={set("prospectName")}
                placeholder="Brand name"
              />
            </Field>
            <Field id="nb-unit" label="Business unit">
              <select
                id="nb-unit"
                value={form.businessUnit}
                onChange={set("businessUnit")}
                className={select}
              >
                {BUSINESS_UNITS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </Field>
            <Field id="nb-web" label="Website / LinkedIn">
              <Input
                id="nb-web"
                value={form.website}
                onChange={set("website")}
                placeholder="brand.com"
              />
            </Field>
            <Field id="nb-ind" label="Industry">
              <select
                id="nb-ind"
                value={form.industry}
                onChange={set("industry")}
                className={select}
              >
                <option value="">Unknown</option>
                {[
                  ...INDUSTRIES,
                  ...(form.industry &&
                  !(INDUSTRIES as readonly string[]).includes(form.industry)
                    ? [form.industry]
                    : []),
                ].map((i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </Field>
          </Section>

          <Section title="Contact">
            <Field id="nb-contact" label="Name">
              <Input
                id="nb-contact"
                value={form.contactName}
                onChange={set("contactName")}
              />
            </Field>
            <Field id="nb-title" label="Title">
              <Input
                id="nb-title"
                value={form.contactTitle}
                onChange={set("contactTitle")}
              />
            </Field>
            <Field id="nb-email" label="Email">
              <Input
                id="nb-email"
                type="email"
                value={form.contactEmail}
                onChange={set("contactEmail")}
              />
            </Field>
            <Field id="nb-phone" label="Phone">
              <Input
                id="nb-phone"
                value={form.contactPhone}
                onChange={set("contactPhone")}
              />
            </Field>
            <Field id="nb-emails" label="Other emails (comma separated)" wide>
              <Input
                id="nb-emails"
                value={form.otherEmails}
                onChange={set("otherEmails")}
              />
            </Field>
          </Section>

          <Section title="Deal">
            <Field id="nb-owner" label="Owner">
              <select
                id="nb-owner"
                value={form.ownerId}
                onChange={set("ownerId")}
                className={select}
              >
                <option value="">Nobody yet</option>
                {owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="nb-source" label="Lead source">
              <select
                id="nb-source"
                value={form.source}
                onChange={set("source")}
                className={select}
              >
                <option value="">Unknown</option>
                {SOURCES.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="nb-ref" label="Referred by / partner">
              <Input
                id="nb-ref"
                value={form.referredBy}
                onChange={set("referredBy")}
              />
            </Field>
            <Field id="nb-scope" label="Scope category">
              <select
                id="nb-scope"
                value={form.scopeCategory}
                onChange={set("scopeCategory")}
                className={select}
              >
                <option value="">None</option>
                {SCOPE_CATEGORIES.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <div className="space-y-1 sm:col-span-2">
              <span className="text-sm font-medium">Service lines</span>
              <div className="flex flex-wrap gap-1.5">
                {serviceOptions.map((x) => (
                  <button
                    key={x}
                    type="button"
                    onClick={() => toggleService(x)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs",
                      form.services.includes(x)
                        ? "border-brand bg-brand/15 font-semibold"
                        : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {x}
                  </button>
                ))}
              </div>
              {form.services.length > 1 && (
                <div className="mt-2 rounded-lg border px-3 py-2">
                  <p className="mb-1.5 text-[11px] text-muted-foreground">
                    $ per service line, for resource planning. Lines left empty share the rest of the deal&apos;s fees equally.
                  </p>
                  <div className="grid grid-cols-[minmax(0,1fr)_7rem_7rem] items-center gap-x-2 gap-y-1 text-xs">
                    <span />
                    <span className="text-muted-foreground">Monthly</span>
                    <span className="text-muted-foreground">One-time</span>
                    {form.services.map((x) => (
                      <ServiceFeeRow
                        key={x}
                        service={x}
                        value={form.serviceFees[x] ?? { monthly: "", oneTime: "" }}
                        onChange={(v) => setForm((f) => ({ ...f, serviceFees: { ...f.serviceFees, [x]: v } }))}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Section>

          <Section title="Value">
            <Field id="nb-monthly" label="Monthly fee (USD)">
              <Input
                id="nb-monthly"
                type="number"
                min={0}
                step={50}
                value={form.monthlyFee}
                onChange={set("monthlyFee")}
                className="tabular-nums"
              />
            </Field>
            <Field id="nb-onetime" label="One-time fee (USD)">
              <Input
                id="nb-onetime"
                type="number"
                min={0}
                step={50}
                value={form.oneTimeFee}
                onChange={set("oneTimeFee")}
                className="tabular-nums"
              />
            </Field>
            <Field id="nb-term" label="Term (months; empty = ongoing)">
              <Input
                id="nb-term"
                type="number"
                min={1}
                max={120}
                value={form.termMonths}
                onChange={set("termMonths")}
                className="tabular-nums"
              />
            </Field>
            <Field id="nb-vsrc" label="Where the number comes from">
              <select
                id="nb-vsrc"
                value={form.valueSource}
                onChange={set("valueSource")}
                className={select}
              >
                {VALUE_SOURCES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              id="nb-prob"
              label={`Probability override % (stage: ${Math.round(stageProbability(form.stage) * 100)}%)`}
            >
              <Input
                id="nb-prob"
                type="number"
                min={0}
                max={100}
                value={form.probabilityOverride}
                onChange={set("probabilityOverride")}
                placeholder="Use the stage's"
                className="tabular-nums"
              />
            </Field>
            <div className="space-y-1">
              <span className="text-sm font-medium">First-year value</span>
              <p className="pt-1.5 text-lg font-semibold tabular-nums">
                {fy == null ? "—" : money(fy)}
              </p>
            </div>
            <Field id="nb-basis" label="Estimate basis (why this number)" wide>
              <Input
                id="nb-basis"
                value={form.valueBasis}
                onChange={set("valueBasis")}
              />
            </Field>
          </Section>

          <Section title="Follow-up">
            <Field id="nb-next" label="Next step" wide>
              <Input
                id="nb-next"
                value={form.nextStep}
                onChange={set("nextStep")}
                placeholder="Send the pitch deck"
              />
            </Field>
            <Field id="nb-next-date" label="Next step date">
              <Input
                id="nb-next-date"
                type="date"
                value={form.nextStepDate}
                onChange={set("nextStepDate")}
              />
            </Field>
            <Field id="nb-touch" label="Last touch">
              <Input
                id="nb-touch"
                type="date"
                value={form.lastTouchDate}
                onChange={set("lastTouchDate")}
              />
            </Field>
            <Field id="nb-revisit" label="Revisit on (on hold or lost)">
              <Input
                id="nb-revisit"
                type="date"
                value={form.revisitDate}
                onChange={set("revisitDate")}
              />
            </Field>
            {existing && <ActivityLog dealId={existing.id} last={existing.lastActivity} />}
          </Section>

          <Section title="Links">
            <Field id="nb-quotes" label="Quotient quote numbers">
              <Input
                id="nb-quotes"
                value={form.quoteNumbers}
                onChange={set("quoteNumbers")}
                placeholder="552, 555"
              />
            </Field>
            <Field id="nb-streak" label="Streak box">
              <Input
                id="nb-streak"
                value={form.streakUrl}
                onChange={set("streakUrl")}
              />
            </Field>
            <Field id="nb-asana" label="Asana task">
              <Input
                id="nb-asana"
                value={form.asanaUrl}
                onChange={set("asanaUrl")}
                placeholder="https://app.asana.com/…"
              />
            </Field>
            {form.streakUrl && (
              <a
                href={hrefOf(form.streakUrl)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 self-end pb-2 text-xs text-brand hover:underline"
              >
                Open in Streak <ExternalLink className="size-3" />
              </a>
            )}
          </Section>

          <Field id="nb-notes" label="Notes" wide>
            <Textarea
              id="nb-notes"
              rows={4}
              value={form.notes}
              onChange={set("notes")}
            />
          </Field>
        </form>

        <DialogFooter className="gap-2 sm:justify-between">
          {existing ? (
            <Button
              variant="ghost"
              className="text-destructive"
              onClick={() => onDelete(existing)}
            >
              <Trash2 className="size-4" /> Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="brand"
              type="submit"
              form="nb-form"
              disabled={saving || (stageMoved && !form.stageNote.trim()) || wonBlocked}
              title={
                wonBlocked
                  ? "Finish the close checklist before Won"
                  : stageMoved && !form.stageNote.trim()
                    ? "Say what happened and why it moves"
                    : undefined
              }
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ServiceFeeRow({
  service,
  value,
  onChange,
}: {
  service: string;
  value: { monthly: string; oneTime: string };
  onChange: (v: { monthly: string; oneTime: string }) => void;
}) {
  return (
    <>
      <span className="truncate font-medium">{service}</span>
      <Input
        type="number"
        min={0}
        step="any"
        inputMode="decimal"
        aria-label={`${service} monthly`}
        className="h-8 text-xs"
        value={value.monthly}
        onChange={(e) => onChange({ ...value, monthly: e.target.value })}
      />
      <Input
        type="number"
        min={0}
        step="any"
        inputMode="decimal"
        aria-label={`${service} one-time`}
        className="h-8 text-xs"
        value={value.oneTime}
        onChange={(e) => onChange({ ...value, oneTime: e.target.value })}
      />
    </>
  );
}
