"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, Loader2, RefreshCw, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { KpiSyncReport } from "@/lib/kpi/sync";

type Run = { id: string; trigger: string; startedAt: string; finishedAt: string | null; report: KpiSyncReport | null; error: string | null };
type Status = {
  ga4: { oauthConfigured: boolean; connected: boolean; email: string | null; serviceAccount: string | null };
  googleAds: { configured: boolean; granted: boolean; serviceAccount: string | null };
  meta: { connected: boolean; adAccounts: number | null; updatedAt: string | null };
  klaviyo: { clients: string[] };
  shopify: { configured: boolean; stores: string[] };
  runs: Run[];
};

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Paste-once Meta system user token (never shown back). */
function MetaToken({ connected, onDone }: { connected: boolean; onDone: () => void }) {
  const [token, setToken] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/integrations/meta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not save the token");
      return json as { adAccounts: number };
    },
    onSuccess: (r) => {
      toast.success(`Meta connected · ${r.adAccounts} ad account(s)`);
      setToken("");
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async () => {
      await fetch("/api/integrations/meta", { method: "DELETE" });
    },
    onSuccess: onDone,
  });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        type="password"
        autoComplete="off"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder={connected ? "Paste a new token to replace it" : "System user access token"}
        className="h-8 w-80 rounded-md border border-input bg-transparent px-2 text-xs outline-none focus:border-brand"
      />
      <Button size="sm" variant="brand" disabled={!token.trim() || save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null} Save
      </Button>
      {connected && (
        <Button size="sm" variant="outline" disabled={remove.isPending} onClick={() => remove.mutate()}>
          <Unplug className="size-3.5" /> Disconnect
        </Button>
      )}
    </div>
  );
}

/** Sync & Export → KPIs tab: where each client's Main KPI numbers come from. */
export function KpiSyncAdmin() {
  const qc = useQueryClient();
  const { data, error, isLoading } = useQuery<Status>({
    queryKey: ["kpi-sync"],
    queryFn: async () => {
      const res = await fetch("/api/admin/kpi-sync");
      if (!res.ok) throw new Error(`Could not load the KPI sync status (HTTP ${res.status})`);
      return res.json();
    },
  });

  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("ga");
    if (result === "connected") toast.success("Google Analytics connected");
    if (result === "failed") toast.error("Google Analytics didn't connect. Check the redirect URL in the Google Cloud OAuth client.");
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("shopify") === "failed") toast.error(`Shopify didn't connect: ${shopifyFailReason(sp.get("reason"))}`, { duration: 20000 });
  }, []);

  const run = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/admin/kpi-sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Sync failed");
      return json as KpiSyncReport;
    },
    onSuccess: (r) => {
      const failed = r.clients.filter((c) => c.error).length;
      if (failed) toast.error(`${failed} client(s) failed — see History`);
      else toast.success(`KPI data pulled for ${r.clients.length} client(s)`);
      qc.invalidateQueries({ queryKey: ["kpi-sync"] });
      qc.invalidateQueries({ queryKey: ["kpi-readings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const disconnect = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/integrations/google-analytics/connect", { method: "DELETE" });
      if (!res.ok) throw new Error("Could not disconnect");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["kpi-sync"] }),
  });

  if (error) return <p className="text-sm text-red-500">{(error as Error).message}</p>;
  if (isLoading || !data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const { ga4 } = data;

  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Each client&apos;s Main KPIs are computed from its data sources, pulled every morning into the hub. Pick each client&apos;s sources on its profile (Contract
        &amp; services → Main KPIs).
      </p>

      <section className="space-y-2 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-bold">Google Analytics (GA4) &amp; Google Ads</h2>
          <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", ga4.connected ? "bg-emerald-500/15 text-emerald-500" : "bg-orange-500/15 text-orange-500")}>
            {ga4.connected ? `Connected · ${ga4.email ?? "account"}` : "Not connected"}
          </span>
          <div className="ml-auto flex gap-2">
            {ga4.oauthConfigured && (
              <Button variant={ga4.connected ? "outline" : "brand"} size="sm" asChild>
                <a href="/api/integrations/google-analytics/connect">
                  <ExternalLink className="size-3.5" /> {ga4.connected ? "Reconnect" : "Connect Google Analytics"}
                </a>
              </Button>
            )}
            {ga4.connected && (
              <Button variant="outline" size="sm" disabled={disconnect.isPending} onClick={() => disconnect.mutate()}>
                <Unplug className="size-3.5" /> Disconnect
              </Button>
            )}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Sign in as <b className="text-foreground">analytics@1o8.agency</b> (read-only access). Every GA4 property that account sees can then be picked on a client&apos;s
          profile.
          {!ga4.connected && ga4.serviceAccount && (
            <>
              {" "}
              Until then, properties shared with <b className="text-foreground">{ga4.serviceAccount}</b> as Viewer also work.
            </>
          )}
        </p>
        <p className="text-xs text-muted-foreground">
          <b className="text-foreground">Google Ads:</b>{" "}
          {!data.googleAds.configured ? (
            <span className="text-orange-500">set GOOGLE_ADS_DEVELOPER_TOKEN (1o8 MCC → Admin → API Center) and redeploy.</span>
          ) : !data.googleAds.granted ? (
            data.googleAds.serviceAccount ? (
              <span>
                read as the service account <b className="text-foreground">{data.googleAds.serviceAccount}</b>: add it as a user (Read only) of 1o8&apos;s MCC
                (Admin → Access and security). Or reconnect the Google account above and grant Google Ads.
              </span>
            ) : (
              <span className="text-orange-500">Reconnect the Google account above to grant Google Ads access.</span>
            )
          ) : (
            <span className="text-emerald-500">reading the accounts under 1o8&apos;s MCC.</span>
          )}{" "}
          Each client&apos;s Google Ads customer ID (on its profile) is pulled daily; GA4&apos;s Google Ads link is the fallback.
        </p>
      </section>

      <section className="space-y-2 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-bold">Meta ads</h2>
          <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", data.meta.connected ? "bg-emerald-500/15 text-emerald-500" : "bg-orange-500/15 text-orange-500")}>
            {data.meta.connected ? `Connected · ${data.meta.adAccounts ?? 0} ad accounts` : "Not connected"}
          </span>
        </div>
        <MetaToken connected={data.meta.connected} onDone={() => qc.invalidateQueries({ queryKey: ["kpi-sync"] })} />
        {!data.meta.connected && (
          <ol className="list-decimal space-y-0.5 pl-5 text-xs text-muted-foreground">
            <li>developers.facebook.com → My Apps → Create app (type Business), linked to 1o8&apos;s Business Manager; add the Marketing API.</li>
            <li>Business settings → Users → System users → Add (Employee) → Assign assets: the clients&apos; ad accounts with &ldquo;View performance&rdquo;.</li>
            <li>Generate token for that app with the ads_read permission (it doesn&apos;t expire) and paste it here.</li>
          </ol>
        )}
      </section>

      <section className="space-y-1 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-bold">Klaviyo</h2>
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
            {data.klaviyo.clients.length ? `${data.klaviyo.clients.length} client(s): ${data.klaviyo.clients.join(", ")}` : "No clients yet"}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          One key per client, set on its profile. In the client&apos;s Klaviyo: Settings → Account → API keys → Create private API key → &ldquo;Read-only&rdquo; (or
          Custom with Metrics: Read).
        </p>
      </section>

      <section className="space-y-1 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-bold">Shopify</h2>
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
            {data.shopify.stores.length ? `${data.shopify.stores.length} store(s) connected: ${data.shopify.stores.join(", ")}` : "No stores yet"}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          A custom-distribution app installs on one store, so each client store gets its own app: Dev Dashboard → Create app &ldquo;1o8 Hub – Brand&rdquo; → App URL{" "}
          <code>{"<hub>/api/integrations/shopify/install"}</code>, redirect URL <code>{"<hub>/api/integrations/shopify/callback"}</code>, scopes{" "}
          <code>read_orders, read_reports, read_products, read_customers</code> → release → Distribution: custom, the store&apos;s myshopify domain. Then on the
          client&apos;s profile: Add app keys (client ID + secret from the app&apos;s Settings) → Connect.
        </p>
      </section>

      <section className="rounded-xl border bg-card">
        <header className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-sm font-bold">History</h2>
          <Button variant="brand" size="sm" disabled={run.isPending} onClick={() => run.mutate()}>
            {run.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Sync now
          </Button>
        </header>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-2">When</th>
              <th className="px-3 py-2">Clients</th>
              <th className="px-3 py-2">Result</th>
            </tr>
          </thead>
          <tbody>
            {data.runs.map((r) => (
              <tr key={r.id} className="border-t border-border/40 text-xs">
                <td className="whitespace-nowrap px-4 py-1.5 text-sm">
                  {when(r.startedAt)} <span className="text-muted-foreground">· {r.trigger}</span>
                </td>
                <td className="px-3 py-1.5">
                  {r.report?.clients.length ? r.report.clients.map((c) => `${c.code} (${c.days}d)`).join(", ") : "—"}
                </td>
                <td className="px-3 py-1.5">
                  {r.error ? <span className="text-red-500">{r.error}</span> : r.finishedAt ? <span className="text-emerald-500">OK</span> : "Running…"}
                </td>
              </tr>
            ))}
            {!data.runs.length && (
              <tr>
                <td colSpan={3} className="px-4 py-3 text-sm text-muted-foreground">
                  No syncs yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}

/** Plain words for the callback's failure codes (see /api/integrations/shopify/callback). */
function shopifyFailReason(reason: string | null): string {
  switch (reason) {
    case "bad_secret":
      return "the client secret saved for this store doesn't match its app. Replace app keys with the store's own app's Client ID and secret.";
    case "no_app":
      return "this store has no app keys. Add app keys on the client's profile first.";
    case "expired":
      return "the connect took too long or started in another tab. Click Connect again.";
    case "token_401":
    case "token_400":
      return "Shopify rejected the app keys (wrong Client ID / secret pair). Replace app keys and try again.";
    case "token_403":
      return "Shopify blocked the hub's server: check the app's IP allowlist (ASNs 16509 and 14618, United States).";
    case null:
      return "check the app's redirect URL and scopes.";
    default:
      return reason.startsWith("token") ? `Shopify's token request failed (${reason.replace("token_", "HTTP ")}).` : "check the app's redirect URL and scopes.";
  }
}
