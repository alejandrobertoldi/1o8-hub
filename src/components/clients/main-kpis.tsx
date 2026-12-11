"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Sparkles, X } from "lucide-react";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  KPI_CATALOG,
  KPI_SOURCE_LABELS,
  MAIN_KPI_SHEET_FIELD,
  MAIN_KPIS_FIELD,
  kpiDef,
  kpiLabel,
  kpisSheetText,
  parseClientKpis,
  serializeClientKpis,
  suggestKpisFromText,
  type ClientKpi,
  type KpiSource,
} from "@/lib/clients/kpis";
import { cn } from "@/lib/utils";
import { EditableCell } from "./editable-cell";
import { formatKpi } from "@/lib/kpi/values";
import { formatGoogleAdsId } from "@/lib/onboarding/checklist";
import type { ClientKpiReadings, KpiReading } from "@/lib/kpi/sync";

const GA4_PROPERTY_FIELD = "GA4Property";

/** Where this client's KPI numbers come from: GA4, Shopify, Meta, Klaviyo (and its Google Ads account, on file). */
export function KpiDataSources({
  clientIdCode,
  rawData,
  readOnly,
  onSave,
}: {
  clientIdCode: string;
  rawData: Record<string, string>;
  readOnly: boolean;
  onSave: (field: string, value: string) => Promise<void>;
}) {
  return (
    <div className="grid overflow-hidden rounded-lg border border-border/50 text-xs lg:grid-cols-2">
      <SourceRow name="GA4" what="Sessions, conversion rate, site revenue">
        <SourcePicker
          showLabel={false}
          label="GA4"
          value={String(rawData[GA4_PROPERTY_FIELD] ?? "")}
          readOnly={readOnly}
          onSave={(v) => onSave(GA4_PROPERTY_FIELD, v)}
          endpoint="/api/kpi/properties"
          queryKey="ga4-properties"
          notConnected="Connect GA4 in Sync & Export → KPIs"
          fallbackName={(id) => `Property ${id}`}
          tone="border-orange-500/30 bg-orange-500/10 text-orange-400"
        />
      </SourceRow>
      <SourceRow name="Shopify" what="Net sales, orders, new customers">
        <ShopifyStore showLabel={false} clientIdCode={clientIdCode} value={String(rawData.ShopifyStore ?? "")} readOnly={readOnly} onSave={onSave} />
      </SourceRow>
      <SourceRow name="Meta Ads" what="Spend, ROAS, purchases">
        <SourcePicker
          showLabel={false}
          label="Meta"
          value={String(rawData[META_AD_ACCOUNT_FIELD] ?? "")}
          readOnly={readOnly}
          onSave={(v) => onSave(META_AD_ACCOUNT_FIELD, v)}
          endpoint="/api/kpi/meta-accounts"
          queryKey="meta-accounts"
          notConnected="Connect Meta in Sync & Export → KPIs"
          fallbackName={(id) => `act_${id}`}
          tone="border-sky-500/30 bg-sky-500/10 text-sky-400"
        />
      </SourceRow>
      <SourceRow name="Google Ads" what="Spend, clicks, conversions">
        <GoogleAdsAccount showLabel={false} value={String(rawData[GOOGLE_ADS_FIELD] ?? "")} readOnly={readOnly} onSave={onSave} />
      </SourceRow>
      <SourceRow name="Klaviyo" what="Email revenue, flows, engagement">
        <KlaviyoKey showLabel={false} clientIdCode={clientIdCode} readOnly={readOnly} />
      </SourceRow>
    </div>
  );
}

/** One data source: its name and what it feeds on the left, its account / connection on the right. */
function SourceRow({ name, what, children }: { name: string; what: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-3 border-b border-border/30 px-3 py-2 lg:odd:border-r">
      <div className="w-36 shrink-0">
        <div className="text-[13px] font-semibold text-foreground">{name}</div>
        <div className="text-[11px] leading-tight text-muted-foreground">{what}</div>
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const GOOGLE_ADS_FIELD = "GoogleAdsCustomerId";

/** The GA4 property picker on its own (bulk connections table). */
export function Ga4PropertyPicker({ value, readOnly, onSave }: { value: string; readOnly: boolean; onSave: (v: string) => void }) {
  return (
    <SourcePicker
      showLabel={false}
      label="GA4"
      value={value}
      readOnly={readOnly}
      onSave={onSave}
      endpoint="/api/kpi/properties"
      queryKey="ga4-properties"
      notConnected="Connect GA4 in Sync & Export → KPIs"
      fallbackName={(id) => `Property ${id}`}
      tone="border-orange-500/30 bg-orange-500/10 text-orange-400"
    />
  );
}

/** The Meta ad account picker on its own (bulk connections table). */
export function MetaAdAccountPicker({ value, readOnly, onSave }: { value: string; readOnly: boolean; onSave: (v: string) => void }) {
  return (
    <SourcePicker
      showLabel={false}
      label="Meta"
      value={value}
      readOnly={readOnly}
      onSave={onSave}
      endpoint="/api/kpi/meta-accounts"
      queryKey="meta-accounts"
      notConnected="Connect Meta in Sync & Export → KPIs"
      fallbackName={(id) => `act_${id}`}
      tone="border-sky-500/30 bg-sky-500/10 text-sky-400"
    />
  );
}

/**
 * The client's Google Ads customer ID (123-456-7890): the KPI sync reads that
 * account daily through 1o8's MCC (several, comma separated, are summed).
 */
export function GoogleAdsAccount({
  value,
  readOnly,
  onSave,
  showLabel = true,
}: {
  value: string;
  readOnly: boolean;
  onSave: (field: string, value: string) => Promise<void>;
  showLabel?: boolean;
}) {
  const digits = value.replace(/\D/g, "");
  return (
    <span className="flex items-center gap-1.5">
      {showLabel && <span className="text-muted-foreground">Google Ads</span>}
      <span className="w-32">
        <EditableCell
          field={GOOGLE_ADS_FIELD}
          value={value}
          readOnly={readOnly}
          type="text"
          // Stored the way Google shows it; anything else stays as typed so the warning explains it.
          onSave={(field, v) => onSave(field, formatGoogleAdsId(v))}
        />
      </span>
      {value.trim() && digits.length !== 10 && <span className="text-orange-400">Use the 10-digit customer ID</span>}
    </span>
  );
}

const META_AD_ACCOUNT_FIELD = "MetaAdAccount";

/** The client's Meta ad account, from the ones 1o8's system user can read. */
/**
 * GA4 properties / Meta ad accounts for a client. Several are allowed (a
 * brand's US and Canada store, say) and summed; stored comma separated.
 */
function SourcePicker({
  label,
  value,
  readOnly,
  onSave,
  endpoint,
  queryKey,
  notConnected,
  fallbackName,
  tone,
  showLabel = true,
}: {
  showLabel?: boolean;
  label: string;
  value: string;
  readOnly: boolean;
  onSave: (v: string) => void;
  endpoint: string;
  queryKey: string;
  notConnected: string;
  fallbackName: (id: string) => string;
  tone: string;
}) {
  const { data: options, error, isLoading } = useQuery<{ id: string; name: string; account?: string }[]>({
    queryKey: ["kpi", queryKey],
    queryFn: async () => {
      const res = await fetch(endpoint);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Could not list ${label} sources`);
      return json;
    },
    enabled: !readOnly,
    staleTime: 10 * 60_000,
    retry: false,
  });
  const ids = value.split(",").map((s) => s.trim()).filter(Boolean);
  const nameOf = (id: string) => options?.find((o) => o.id === id)?.name ?? fallbackName(id);
  const save = (next: string[]) => onSave(next.join(","));
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {showLabel && <span className="text-muted-foreground">{label}</span>}
      {ids.map((id) => (
        <span key={id} className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-px", tone)}>
          {nameOf(id)}
          {!readOnly && (
            <button type="button" aria-label={`Remove ${nameOf(id)}`} onClick={() => save(ids.filter((x) => x !== id))}>
              <X className="size-3" />
            </button>
          )}
        </span>
      ))}
      {readOnly || error || isLoading ? (
        !ids.length && (
          <span title={error ? (error as Error).message : undefined} className="text-muted-foreground">
            {error ? notConnected : "—"}
          </span>
        )
      ) : (
        <Select value="" onValueChange={(v) => v && save([...ids, v])}>
          <SelectTrigger
            size="sm"
            className={cn("h-7 text-xs", ids.length ? "w-auto gap-1 border-dashed bg-transparent text-muted-foreground shadow-none dark:bg-transparent" : "w-44")}
          >
            <SelectValue placeholder={ids.length ? "+ Add" : `Pick ${label}…`} />
          </SelectTrigger>
          <SelectContent>
            {options
              ?.filter((o) => !ids.includes(o.id))
              .map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.name}
                  {o.account && <span className="ml-1 text-muted-foreground">· {o.account}</span>}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      )}
    </span>
  );
}

/**
 * The client's Shopify store (its *.myshopify.com domain), its own 1o8 Hub
 * app (one per store: client ID + secret, sealed) and whether the hub can read it.
 */
export function ShopifyStore({
  clientIdCode,
  value,
  readOnly,
  onSave,
  showLabel = true,
}: {
  clientIdCode: string;
  value: string;
  readOnly: boolean;
  onSave: (field: string, value: string) => Promise<void>;
  showLabel?: boolean;
}) {
  const qc = useQueryClient();
  const [keys, setKeys] = useState<{ clientId: string; clientSecret: string } | null>(null);
  const queryKey = ["kpi", "shopify", clientIdCode, value];
  const { data } = useQuery<{ configured: boolean; ownApp: boolean; shop: string | null; connected: boolean }>({
    queryKey,
    queryFn: async () => (await fetch(`/api/clients/${encodeURIComponent(clientIdCode)}/shopify`)).json(),
  });
  const saveApp = useMutation({
    mutationFn: async (app: { clientId: string; clientSecret: string }) => {
      const res = await fetch(`/api/clients/${encodeURIComponent(clientIdCode)}/shopify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(app),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not save the app");
    },
    onSuccess: () => {
      setKeys(null);
      qc.invalidateQueries({ queryKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const input = "h-7 w-36 rounded-md border border-input bg-transparent px-2 text-xs outline-none focus:border-brand";
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {showLabel && <span className="text-muted-foreground">Shopify</span>}
      <span className="w-56">
        <EditableCell field="ShopifyStore" value={value} readOnly={readOnly} onSave={onSave} type="text" />
      </span>
      {!value.trim() && !readOnly && <span className="text-muted-foreground">Add the store&apos;s .myshopify.com domain (Shopify admin → Settings → Domains)</span>}
      {value.trim() && data && !data.shop && <span className="text-orange-400">Use the brand.myshopify.com domain</span>}
      {data?.shop && data.connected && <span className="text-emerald-500">Connected</span>}
      {data?.shop && !data.connected && !readOnly && keys && (
        <>
          <input autoFocus autoComplete="off" value={keys.clientId} onChange={(e) => setKeys({ ...keys, clientId: e.target.value })} placeholder="App client ID" className={input} />
          <input
            type="password"
            autoComplete="off"
            value={keys.clientSecret}
            onChange={(e) => setKeys({ ...keys, clientSecret: e.target.value })}
            placeholder="Client secret"
            className={input}
          />
          <Button size="xs" variant="brand" disabled={!keys.clientId.trim() || !keys.clientSecret.trim() || saveApp.isPending} onClick={() => saveApp.mutate(keys)}>
            Save
          </Button>
          <Button size="xs" variant="ghost" onClick={() => setKeys(null)}>
            Cancel
          </Button>
        </>
      )}
      {data?.shop && !data.connected && !readOnly && !keys && (
        <>
          {data.configured && (
            <a href={`/api/integrations/shopify/install?shop=${encodeURIComponent(data.shop)}`} className="text-brand hover:underline">
              Connect
            </a>
          )}
          <button
            type="button"
            className={data.ownApp ? "text-muted-foreground hover:text-foreground" : "text-brand hover:underline"}
            onClick={() => setKeys({ clientId: "", clientSecret: "" })}
          >
            {data.ownApp ? "Replace app keys" : "Add app keys"}
          </button>
        </>
      )}
    </span>
  );
}

/** The client's read-only Klaviyo key: admins paste it; nobody sees it again. */
export function KlaviyoKey({
  clientIdCode,
  readOnly,
  showLabel = true,
  connected,
}: {
  clientIdCode: string;
  readOnly: boolean;
  showLabel?: boolean;
  /** Already known (bulk views): skips the per-client status request. */
  connected?: boolean;
}) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const { data } = useQuery<{ connected: boolean; metrics: number | null }>({
    queryKey: ["kpi", "klaviyo", clientIdCode],
    queryFn: async () => (await fetch(`/api/clients/${encodeURIComponent(clientIdCode)}/klaviyo-key`)).json(),
    initialData: connected === undefined ? undefined : { connected, metrics: null },
  });
  const save = useMutation({
    mutationFn: async (key: string | null) => {
      const res = await fetch(`/api/clients/${encodeURIComponent(clientIdCode)}/klaviyo-key`, {
        method: key ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: key ? JSON.stringify({ key }) : undefined,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not save the Klaviyo key");
    },
    onSuccess: () => {
      setDraft(null);
      qc.invalidateQueries({ queryKey: ["kpi", "klaviyo", clientIdCode] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <span className="flex items-center gap-1.5">
      {showLabel && <span className="text-muted-foreground">Klaviyo</span>}
      {draft !== null ? (
        <>
          <input
            autoFocus
            type="password"
            autoComplete="off"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="pk_… (read-only key)"
            className="h-7 w-44 rounded-md border border-input bg-transparent px-2 text-xs outline-none focus:border-brand"
          />
          <Button size="xs" variant="brand" disabled={!draft.trim() || save.isPending} onClick={() => save.mutate(draft.trim())}>
            Save
          </Button>
          <Button size="xs" variant="ghost" onClick={() => setDraft(null)}>
            Cancel
          </Button>
        </>
      ) : data?.connected ? (
        <span className="flex items-center gap-1">
          <span className="text-emerald-500">Connected</span>
          {!readOnly && (
            <>
              <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setDraft("")}>
                Replace
              </button>
              <button type="button" className="text-muted-foreground hover:text-red-500" onClick={() => save.mutate(null)}>
                Remove
              </button>
            </>
          )}
        </span>
      ) : readOnly ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        <button type="button" className="text-brand hover:underline" onClick={() => setDraft("")}>
          Add key
        </button>
      )}
    </span>
  );
}

const STATUS_TONE = { on_track: "text-emerald-500", behind: "text-red-500" } as const;

/** This month (through yesterday) and last month for one KPI. */
function KpiNumbers({ reading }: { reading: KpiReading | undefined }) {
  if (!reading) return null;
  if (!reading.mtd && !reading.lastMonth) return <span className="text-[11px] text-muted-foreground">No data yet</span>;
  const basis = reading.mtd?.basis ?? reading.lastMonth?.basis;
  return (
    <span className="flex items-baseline gap-2 text-xs tabular-nums" title={basis ? `From ${basis}` : undefined}>
      <span className={cn("font-semibold", reading.status ? STATUS_TONE[reading.status] : "text-foreground")}>
        {reading.mtd ? formatKpi(reading.mtd) : "—"}
        <span className="ml-0.5 text-[10px] font-normal text-muted-foreground">MTD</span>
      </span>
      {reading.lastMonth && <span className="text-muted-foreground">last mo. {formatKpi(reading.lastMonth)}</span>}
      {basis && !basis.startsWith("Shopify") && basis.includes("until") && <span className="text-[10px] text-orange-400">GA4</span>}
    </span>
  );
}

const SOURCES = Object.keys(KPI_SOURCE_LABELS) as KpiSource[];
const SOURCE_TONE: Record<KpiSource, string> = {
  shopify: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500",
  shopify_ads: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500",
  ads: "border-sky-500/30 bg-sky-500/10 text-sky-400",
  ga4: "border-orange-500/30 bg-orange-500/10 text-orange-400",
  retail: "border-violet-500/30 bg-violet-500/10 text-violet-400",
  email: "border-pink-500/30 bg-pink-500/10 text-pink-400",
  social: "border-pink-500/30 bg-pink-500/10 text-pink-400",
  other: "border-border text-muted-foreground",
};

/** The KPI menu, grouped by where the number comes from (Shopify first). */
export function KpiSelect({ exclude, onPick, placeholder = "Add a KPI…" }: { exclude: string[]; onPick: (key: string) => void; placeholder?: string }) {
  return (
    <Select value="" onValueChange={(v) => v && onPick(v)}>
      <SelectTrigger size="sm" className="h-8 w-56">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {SOURCES.map((s) => {
          const items = KPI_CATALOG.filter((k) => k.source === s && (k.key === "custom" || !exclude.includes(k.key)));
          if (!items.length) return null;
          return (
            <SelectGroup key={s}>
              <SelectLabel>{KPI_SOURCE_LABELS[s]}</SelectLabel>
              {items.map((k) => (
                <SelectItem key={k.key} value={k.key}>
                  {k.label}
                </SelectItem>
              ))}
            </SelectGroup>
          );
        })}
      </SelectContent>
    </Select>
  );
}

/** Text that saves on blur (target, note, custom label). */
function InlineInput({ value, placeholder, readOnly, onSave, className }: { value: string; placeholder: string; readOnly: boolean; onSave: (v: string) => void; className?: string }) {
  const [draft, setDraft] = useState(value);
  if (readOnly) return value ? <span className={cn("text-xs", className)}>{value}</span> : null;
  return (
    <input
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft.trim() !== value && onSave(draft.trim())}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className={cn("h-7 rounded-md border border-input bg-transparent px-2 text-xs outline-none focus:border-brand", className)}
    />
  );
}

/**
 * Main KPIs (client profile → Contract & services): an ordered list picked
 * from the catalog, each with an optional target and note. Saving writes the
 * hub's list and the readable text the AAC sheet shows.
 */
export function MainKpis({
  clientIdCode,
  rawData,
  readOnly,
  onSave,
}: {
  clientIdCode: string;
  rawData: Record<string, string>;
  readOnly: boolean;
  onSave: (field: string, value: string) => Promise<void>;
}) {
  const kpis = parseClientKpis(rawData[MAIN_KPIS_FIELD]);
  const legacy = String(rawData[MAIN_KPI_SHEET_FIELD] ?? "").trim();
  const suggested = kpis.length ? [] : suggestKpisFromText(legacy);
  const [busy, setBusy] = useState(false);
  const { data: readings } = useQuery<ClientKpiReadings[]>({
    queryKey: ["kpi-readings", clientIdCode],
    queryFn: async () => {
      const res = await fetch(`/api/kpi/readings?client=${encodeURIComponent(clientIdCode)}`);
      return res.ok ? res.json() : [];
    },
    enabled: kpis.length > 0,
  });
  const readingFor = (i: number) => readings?.[0]?.kpis[i];

  const save = async (next: ClientKpi[]) => {
    setBusy(true);
    try {
      await onSave(MAIN_KPIS_FIELD, serializeClientKpis(next));
      await onSave(MAIN_KPI_SHEET_FIELD, kpisSheetText(next));
    } finally {
      setBusy(false);
    }
  };
  const update = (i: number, patch: Partial<ClientKpi>) => save(kpis.map((k, j) => (j === i ? { ...k, ...patch } : k)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...kpis];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    save(next);
  };

  return (
    <div className="space-y-2">
      {!kpis.length && legacy && legacy !== "-" && legacy !== "." && (
        <div className="rounded-md border border-dashed border-border/60 p-2 text-xs">
          <p className="whitespace-pre-line text-muted-foreground">{legacy}</p>
          {!readOnly && suggested.length > 0 && (
            <Button size="xs" variant="outline" className="mt-2" disabled={busy} onClick={() => save(suggested)}>
              <Sparkles className="size-3" /> Use {suggested.map((k) => kpiLabel(k)).join(", ")}
            </Button>
          )}
        </div>
      )}

      {kpis.length > 0 && (
        <ol className="space-y-1.5">
          {kpis.map((k, i) => {
            const def = kpiDef(k.key);
            const source = def?.source ?? "other";
            return (
              <li key={`${k.key}-${i}`} className="flex flex-wrap items-center gap-1.5 text-sm">
                <span className="w-4 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                {k.key === "custom" ? (
                  <InlineInput value={k.label ?? ""} placeholder="KPI name" readOnly={readOnly} onSave={(v) => update(i, { label: v })} className="w-40 font-medium" />
                ) : (
                  <span className="font-medium" title={def?.hint}>
                    {kpiLabel(k)}
                  </span>
                )}
                <span className={cn("rounded-full border px-1.5 py-px text-[10px]", SOURCE_TONE[source])}>{KPI_SOURCE_LABELS[source]}</span>
                <KpiNumbers reading={readingFor(i)} />
                <InlineInput value={k.target ?? ""} placeholder="Target" readOnly={readOnly} onSave={(v) => update(i, { target: v || undefined })} className="w-28" />
                <InlineInput value={k.note ?? ""} placeholder="Note" readOnly={readOnly} onSave={(v) => update(i, { note: v || undefined })} className="w-32 text-muted-foreground" />
                {!readOnly && (
                  <span className="ml-auto flex items-center">
                    <button type="button" disabled={busy || i === 0} onClick={() => move(i, -1)} className="p-1 text-muted-foreground hover:text-foreground disabled:opacity-30" aria-label="Move up">
                      <ArrowUp className="size-3" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || i === kpis.length - 1}
                      onClick={() => move(i, 1)}
                      className="p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
                      aria-label="Move down"
                    >
                      <ArrowDown className="size-3" />
                    </button>
                    <button type="button" disabled={busy} onClick={() => save(kpis.filter((_, j) => j !== i))} className="p-1 text-muted-foreground hover:text-red-500" aria-label="Remove">
                      <X className="size-3" />
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {!readOnly && <KpiSelect exclude={kpis.map((k) => k.key)} onPick={(key) => save([...kpis, { key }])} />}
      {readOnly && !kpis.length && !legacy && <span className="text-sm text-muted-foreground">—</span>}
    </div>
  );
}
