/* eslint-disable react-doctor/react-compiler-destructure-method */
/* eslint-disable react-doctor/no-cascading-set-state */
/* eslint-disable react-doctor/prefer-useReducer */
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KpiSelect } from "./main-kpis";
import { MAIN_KPI_SHEET_FIELD, MAIN_KPIS_FIELD, kpiLabel, kpisSheetText, serializeClientKpis, type ClientKpi } from "@/lib/clients/kpis";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChevronDown, ChevronRight, FolderTree, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import type { FolderPreview } from "@/lib/onboarding/sheet-folder-tree";
import { TEAM_ROLES } from "@/lib/constants";
import { AAC_SERVICES } from "@/lib/clients/sow";
import type { ClientPrefill } from "@/lib/new-business/client-setup";
import { cn } from "@/lib/utils";
import { hasAdminPowers } from "@/lib/roles";

export interface ClientEditData {
  clientIdCode: string;
  clientName: string;
  clientStatus: string;
  clientType: "AIA" | "NTA" | null;
  offboardingDate?: string;
}

/**
 * Read an error message from a failed Response without assuming a JSON body.
 * A crashed route (e.g. 500) often returns an empty or non-JSON body; calling
 * res.json() on that throws "Unexpected end of JSON input" and masks the real
 * status. Fall back to the JSON `error` field, then raw text, then status.
 */
async function errorMessage(res: Response, fallback: string): Promise<string> {
  const text = await res.text().catch(() => "");
  if (text) {
    try {
      const data = JSON.parse(text);
      if (data?.error) return data.error;
    } catch {
      return `${fallback} (${res.status} ${res.statusText}): ${text.slice(0, 200)}`;
    }
  }
  return `${fallback} (${res.status} ${res.statusText || "server error"})`;
}

/** Roles asked for when a client is created; the Account Manager is required. */
const REQUIRED_ROLE = "AccountManager_MF";
const TEAM_ROLE_LIST = Object.entries(TEAM_ROLES).map(([key, label]) => ({ key, label }));
type TeamMember = { id: string; name: string | null; email: string; role?: string };

/** AAC sheet choices (the values the sheet uses today). */
const TIERS = ["1", "2", "3"];
const RETAINER_TYPES = ["Retainer", "Project", "Website", "Website Maintenance"];
const SOW_TYPES = ["Retainer", "Project", "No Scope"];
/** "2026-04-30" → "April 30, 2026", the sheet's way of writing the last day of term. */
const sheetDate = (iso: string) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";

/** Section heading inside the New Client form. */
function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 border-t pt-3">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{title}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

/** A labelled choice from a short list, "None" first. */
function Choice({ label, value, options, onChange, disabled }: { label: string; value: string; options: string[]; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <div className="space-y-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Select value={value || "__none__"} onValueChange={(v) => onChange(v === "__none__" ? "" : v)} disabled={disabled}>
        <SelectTrigger className="h-8 w-full text-xs">
          <SelectValue placeholder="None" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__"><span className="text-muted-foreground">None</span></SelectItem>
          {options.map((o) => (
            <SelectItem key={o} value={o}>{o}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

interface NewClientDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When provided, dialog opens in edit mode */
  editData?: ClientEditData;
  /** Starting values, e.g. from a won New Business deal (read when the dialog mounts). */
  prefill?: ClientPrefill;
  /** Called with the new code once the client and its fields are saved. */
  onCreated?: (clientIdCode: string) => void | Promise<void>;
}

export function NewClientDialog({ open, onOpenChange, editData, prefill, onCreated }: NewClientDialogProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isEditMode = !!editData;

  const [clientIdCode, setClientIdCode] = useState("");
  // A prefill (won deal) is read once: the caller mounts the dialog when it opens it.
  const [clientName, setClientName] = useState(prefill?.clientName ?? "");
  const [clientStatus, setClientStatus] = useState("Active");
  const [team, setTeam] = useState<Record<string, string>>({});
  // AAC sheet columns (raw_data keys), saved after the client is created.
  const [aacFields, setAacFields] = useState<Record<string, string>>(prefill?.fields ?? {});
  const [services, setServices] = useState<string[]>(prefill?.services ?? []);
  // Drive folders: off unless asked for; the Level 1 folders to create (null = as the sheet says).
  const [createFolders, setCreateFolders] = useState(false);
  const [showFolders, setShowFolders] = useState(false);
  const [folderPick, setFolderPick] = useState<string[] | null>(null);
  const { data: folderData, isLoading: foldersLoading } = useQuery<{ source: "sheet" | "default"; folders: FolderPreview[] }>({
    queryKey: ["drive-structure"],
    queryFn: async () => {
      const res = await fetch("/api/onboarding/drive-structure");
      if (!res.ok) throw new Error("Could not read the folder structure");
      return res.json();
    },
    enabled: open && !isEditMode && createFolders,
    staleTime: 300_000,
  });
  const pickedFolders = folderPick ?? (folderData?.folders ?? []).filter((f) => f.include).map((f) => f.name);
  const field = (k: string) => aacFields[k] ?? "";
  const setField = (k: string) => (v: string) => setAacFields((f) => ({ ...f, [k]: v }));
  const [offboardingDate, setOffboardingDate] = useState("");
  const [kpis, setKpis] = useState<ClientKpi[]>([]);
  const [shopifyStore, setShopifyStore] = useState("");
  const [error, setError] = useState("");
  // Same people the onboarding "Assign Team" step offers: admins and editors.
  const { data: members = [] } = useQuery<TeamMember[]>({
    queryKey: ["team-members"],
    queryFn: async () => {
      const res = await fetch("/api/team");
      return res.ok ? res.json() : [];
    },
    enabled: open && !isEditMode,
    staleTime: 60_000,
  });
  const staff = members
    .filter((m) => hasAdminPowers(m.role) || m.role === "editor")
    .sort((a, b) => (a.name ?? a.email).localeCompare(b.name ?? b.email));

  // Populate form when editData changes
  useEffect(() => {
    if (editData && open) {
      setClientIdCode(editData.clientIdCode);
      setClientName(editData.clientName || "");
      setClientStatus(editData.clientStatus || "Active");
      setOffboardingDate(editData.offboardingDate || "");
      setError("");
    }
  }, [editData, open]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (isEditMode) {
        const res = await fetch(`/api/clients/${encodeURIComponent(editData.clientIdCode)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientName,
            clientStatus,
            ...(clientStatus === "Inactive" ? { offboardingDate } : {}),
          }),
        });
        if (!res.ok) {
          throw new Error(await errorMessage(res, "Failed to update client"));
        }
        return res.json();
      }
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientIdCode,
          clientName,
          clientStatus,
          ...(clientStatus === "Inactive" ? { offboardingDate } : {}),
        }),
      });
      if (!res.ok) {
        throw new Error(await errorMessage(res, "Failed to create client"));
      }
      const created = await res.json();
      // Main KPIs and the Shopify store go through the regular field save, so
      // the AAC sheet gets the KPI list like any other edit.
      const fields: [string, string][] = Object.entries(aacFields)
        .map(([k, v]) => [k, v.trim()] as [string, string])
        .filter(([, v]) => v);
      for (const sv of services) fields.push([`Service: ${sv}`, sv]);
      if (kpis.length) fields.push([MAIN_KPIS_FIELD, serializeClientKpis(kpis)], [MAIN_KPI_SHEET_FIELD, kpisSheetText(kpis)]);
      if (shopifyStore.trim()) fields.push(["ShopifyStore", shopifyStore.trim()]);
      // The team goes on the client like the onboarding "Assign Team" step does.
      for (const { key } of TEAM_ROLE_LIST) if (team[key]?.trim()) fields.push([key, team[key].trim()]);
      for (const [field, value] of fields) {
        await fetch(`/api/clients/${encodeURIComponent(created.clientIdCode ?? clientIdCode)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ field, value }),
        });
      }
      await onCreated?.(created.clientIdCode ?? clientIdCode);
      // Drive folders last, and never blocking: the client exists either way, and the
      // onboarding step can create them later.
      if (createFolders && pickedFolders.length) {
        const res = await fetch(`/api/clients/${encodeURIComponent(created.clientIdCode ?? clientIdCode)}/onboarding/drive_folders`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ onlyTopLevel: pickedFolders }),
        });
        if (res.ok) toast.success("Drive folders created");
        else toast.error(`Client created, but the Drive folders failed: ${await errorMessage(res, "Drive folders")}. Retry from onboarding.`);
      }
      return created;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      if (isEditMode) {
        queryClient.invalidateQueries({ queryKey: ["onboarding", editData.clientIdCode] });
      }
      onOpenChange(false);
      resetForm();
      if (!isEditMode) {
        router.push(`/clients/${data.clientIdCode}/onboarding`);
      }
    },
    onError: (err: Error) => {
      setError(err.message);
    },
  });

  function resetForm() {
    setClientIdCode("");
    setClientName("");
    setClientStatus("Active");
    setTeam({});
    setAacFields({});
    setServices([]);
    setCreateFolders(false);
    setShowFolders(false);
    setFolderPick(null);
    setKpis([]);
    setShopifyStore("");
    setOffboardingDate("");
    setError("");
  }

  function handleOpenChange(next: boolean) {
    if (!next) resetForm();
    onOpenChange(next);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!clientIdCode.trim()) {
      setError("Client ID Code is required");
      return;
    }
    if (clientStatus === "Inactive" && !offboardingDate.trim()) {
      setError("An offboarding date is required to mark a client Inactive.");
      return;
    }
    if (!isEditMode && !team[REQUIRED_ROLE]) {
      setError(`Pick the ${TEAM_ROLES[REQUIRED_ROLE]}.`);
      return;
    }
    mutation.mutate();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEditMode ? "Edit Client" : "New Client"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="clientIdCode">
              Client ID Code <span className="text-destructive">*</span>
            </Label>
            <Input
              id="clientIdCode"
              placeholder="e.g. AIM"
              value={clientIdCode}
              onChange={(e) => setClientIdCode(e.target.value)}
              disabled={mutation.isPending || isEditMode}
              className={isEditMode ? "opacity-60" : ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="clientName">Client Name</Label>
            <Input
              id="clientName"
              placeholder="e.g. Brand Name"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              disabled={mutation.isPending}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Status</Label>
              <Select
                value={clientStatus}
                onValueChange={setClientStatus}
                disabled={mutation.isPending}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Active">
                    <span className="text-emerald-500 font-medium">Active</span>
                  </SelectItem>
                  <SelectItem value="Prospect">
                    <span className="text-brand font-medium">Prospect</span>
                  </SelectItem>
                  <SelectItem value="Inactive">
                    <span className="text-red-500 font-medium">Inactive</span>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {clientStatus === "Inactive" && (
            <div className="space-y-2">
              <Label>
                Offboarding date <span className="text-destructive">*</span>
              </Label>
              <DatePicker
                value={offboardingDate}
                onChange={setOffboardingDate}
                placeholder="Select a date"
                className={`h-9 w-full max-w-[180px] text-sm ${
                  offboardingDate
                    ? ""
                    : "border-amber-500/60 text-amber-500 hover:border-amber-500"
                }`}
              />
            </div>
          )}
          {!isEditMode && (
            <>
              <Section title="Client">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground">Brand name</span>
                    <Input className="h-8 text-xs" value={field("BrandName")} onChange={(e) => setField("BrandName")(e.target.value)} placeholder="If different from the client name" />
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground">Website</span>
                    <Input className="h-8 text-xs" value={field("BrandURL")} onChange={(e) => setField("BrandURL")(e.target.value)} placeholder="brand.com" />
                  </div>
                  <Choice label="Tier" value={field("Tier")} options={TIERS} onChange={setField("Tier")} disabled={mutation.isPending} />
                </div>
              </Section>
              <Section title="Contract" hint="As on the signed quote or SOW.">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Choice label="Type of project" value={field("RetainerType")} options={RETAINER_TYPES} onChange={setField("RetainerType")} disabled={mutation.isPending} />
                  <Choice label="SOW" value={field("SOW")} options={SOW_TYPES} onChange={setField("SOW")} disabled={mutation.isPending} />
                  <div className="space-y-1 sm:col-span-2">
                    <span className="text-xs text-muted-foreground">SOW / quote link</span>
                    <Input className="h-8 text-xs" value={field("SOWURL")} onChange={(e) => setField("SOWURL")(e.target.value)} placeholder="https://go.quotientapp.com/q/…" />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <span className="text-xs text-muted-foreground">Term</span>
                    <Input className="h-8 text-xs" value={field("Term")} onChange={(e) => setField("Term")(e.target.value)} placeholder="Signed Jan 6, 2026. 12-month retainer" />
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground">Last day of term</span>
                    <DatePicker
                      value={(() => { const d = field("Last Day of Term"); const t = Date.parse(d); return d && !Number.isNaN(t) ? new Date(t).toISOString().slice(0, 10) : ""; })()}
                      onChange={(iso) => setField("Last Day of Term")(sheetDate(iso))}
                      placeholder="Select a date"
                      className="h-8 w-full text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <span className="text-xs text-muted-foreground">Est. hours / month</span>
                      <Input className="h-8 text-xs" inputMode="decimal" value={field("Estimated Hours TOTAL")} onChange={(e) => setField("Estimated Hours TOTAL")(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <span className="text-xs text-muted-foreground">Est. $ / hour</span>
                      <Input className="h-8 text-xs" inputMode="decimal" value={field("Estimated $ BY HOUR")} onChange={(e) => setField("Estimated $ BY HOUR")(e.target.value)} />
                    </div>
                  </div>
                </div>
              </Section>
              <Section title="Services" hint="What the client pays for.">
                <div className="flex flex-wrap gap-1.5">
                  {AAC_SERVICES.map((sv) => {
                    const on = services.includes(sv);
                    return (
                      <button
                        key={sv}
                        type="button"
                        onClick={() => setServices((list) => (on ? list.filter((x) => x !== sv) : [...list, sv]))}
                        className={cn("rounded-full border px-2.5 py-0.5 text-xs", on ? "border-brand bg-brand/15 text-brand" : "text-muted-foreground hover:border-brand")}
                      >
                        {sv}
                      </button>
                    );
                  })}
                </div>
              </Section>
              <Section title="Contacts">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground">Main contact</span>
                    <Input className="h-8 text-xs" value={field("ClientContactName1")} onChange={(e) => setField("ClientContactName1")(e.target.value)} placeholder="Name" />
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground">Main contact email</span>
                    <Input className="h-8 text-xs" type="email" value={field("ClientContactEmail1")} onChange={(e) => setField("ClientContactEmail1")(e.target.value)} placeholder="name@brand.com" />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <span className="text-xs text-muted-foreground">Billing email</span>
                    <Input className="h-8 text-xs" type="email" value={field("Billingemail1")} onChange={(e) => setField("Billingemail1")(e.target.value)} placeholder="ap@brand.com" />
                  </div>
                </div>
              </Section>
            </>
          )}
          {!isEditMode && (
            <div className="space-y-2">
              <Label>Main KPIs</Label>
              {kpis.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {kpis.map((k, i) => (
                    <span key={k.key} className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 text-xs">
                      {i + 1}. {kpiLabel(k)}
                      <button type="button" aria-label={`Remove ${kpiLabel(k)}`} onClick={() => setKpis(kpis.filter((_, j) => j !== i))}>
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <KpiSelect exclude={kpis.map((k) => k.key)} onPick={(key) => key !== "custom" && setKpis([...kpis, { key }])} />
              <p className="text-xs text-muted-foreground">Targets and notes can be added on the client&apos;s profile.</p>
            </div>
          )}
          {!isEditMode && (
            <div className="space-y-2">
              <Label htmlFor="shopifyStore">Shopify store</Label>
              <Input id="shopifyStore" value={shopifyStore} onChange={(e) => setShopifyStore(e.target.value)} placeholder="brand.myshopify.com" />
            </div>
          )}
          {!isEditMode && (
            <Section title="Drive folders">
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={createFolders} onCheckedChange={(v) => setCreateFolders(v === true)} disabled={mutation.isPending} className="mt-0.5" />
                <span>
                  Create the client&apos;s Drive folders now
                  <span className="block text-xs text-muted-foreground">
                    In the 1o8 Team Drive ({clientStatus === "Prospect" ? "Current Clients → New Business" : clientStatus === "Inactive" ? "2026 Clients → 02 - Inactive Clients" : "2026 Clients → 01 - Active Clients"}), as &ldquo;{clientIdCode.trim() || "CODE"} - {clientName.trim() || "Client Name"}&rdquo;. Leave it off to create them later from onboarding.
                  </span>
                </span>
              </label>
              {createFolders && (
                <div className="rounded-lg border p-2">
                  <button type="button" className="flex w-full items-center gap-1.5 text-left text-xs font-medium" onClick={() => setShowFolders((v) => !v)}>
                    {showFolders ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                    <FolderTree className="size-3.5 text-muted-foreground" />
                    {foldersLoading
                      ? "Reading the folder structure…"
                      : `${pickedFolders.length} of ${folderData?.folders.length ?? 0} main folders will be created`}
                    <span className="ml-auto text-[10px] font-normal text-muted-foreground">
                      {folderData?.source === "sheet" ? "From the AAC sheet's Drive Structure tab" : folderData ? "Built-in structure (the sheet couldn't be read)" : ""}
                    </span>
                  </button>
                  {showFolders && folderData && (
                    <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto pr-1">
                      {folderData.folders.map((f) => {
                        const on = pickedFolders.includes(f.name);
                        return (
                          <li key={f.name}>
                            <label className="flex items-center gap-2 text-xs">
                              <Checkbox
                                checked={on}
                                onCheckedChange={(v) => setFolderPick(v === true ? [...pickedFolders, f.name] : pickedFolders.filter((x) => x !== f.name))}
                              />
                              <span className={cn("font-medium", !on && "text-muted-foreground line-through")}>{f.name}</span>
                              {!f.include && <span className="text-[10px] text-muted-foreground">(Include = No in the sheet)</span>}
                            </label>
                            {on && f.children.length > 0 && (
                              <ul className="ml-6 mt-0.5 space-y-0.5">
                                {f.children.map((c) => (
                                  <li key={c.path} className={cn("text-[11px]", c.include ? "text-muted-foreground" : "text-muted-foreground/50 line-through")}>
                                    {c.path}
                                    {!c.include && " (not created)"}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </Section>
          )}
          {!isEditMode && (
            <div className="space-y-2">
              <Label>Team</Label>
              <p className="text-xs text-muted-foreground">
                Who runs the account. The Account Manager is required; leave a role empty if the client doesn&apos;t have that service.
              </p>
              <div className="grid gap-x-3 gap-y-2 sm:grid-cols-2">
                {TEAM_ROLE_LIST.map(({ key, label }) => (
                  <div key={key} className="space-y-1">
                    <span className="text-xs text-muted-foreground">
                      {label}
                      {key === REQUIRED_ROLE && <span className="text-destructive"> *</span>}
                    </span>
                    <Select
                      value={team[key] || "__none__"}
                      onValueChange={(v) => setTeam((t) => ({ ...t, [key]: v === "__none__" ? "" : v }))}
                      disabled={mutation.isPending}
                    >
                      <SelectTrigger className="h-8 w-full text-xs">
                        <SelectValue placeholder="None" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__"><span className="text-muted-foreground">None</span></SelectItem>
                        {staff.map((m) => (
                          <SelectItem key={m.id} value={m.name ?? m.email}>{m.name ?? m.email}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </div>
          )}
          {error && (
            <p className="text-sm text-destructive">{error}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={mutation.isPending || (clientStatus === "Inactive" && !offboardingDate.trim())}
            >
              {mutation.isPending ? (
                <>
                  <Loader2 className="size-4 mr-1 animate-spin" />
                  {isEditMode ? "Saving…" : "Creating…"}
                </>
              ) : isEditMode ? (
                "Save Changes"
              ) : (
                "Create Client"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
