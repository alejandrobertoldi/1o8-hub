"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NewClientDialog } from "@/components/clients/new-client-dialog";
import type { OpportunityView } from "@/lib/new-business";
import type {
  ClientMatch,
  ClientPrefill,
} from "@/lib/new-business/client-setup";

const REASON: Record<ClientMatch["reason"], string> = {
  name: "same name",
  email: "same contact email",
  domain: "same email / website domain",
};

async function setDealClient(dealId: string, clientIdCode: string | null) {
  const res = await fetch(`/api/new-business/${dealId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientIdCode }),
  });
  if (!res.ok)
    throw new Error(
      (await res.json().catch(() => ({}))).error ?? "Could not link the client",
    );
}

/**
 * On a won deal: the client it became. Offers clients that look like the same
 * company (so an existing client is linked, not duplicated), or opens New
 * Client filled in from the deal.
 */
export function ClientSetupPanel({ deal }: { deal: OpportunityView }) {
  const qc = useQueryClient();
  const [looking, setLooking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);

  const { data, isFetching } = useQuery<{
    matches: ClientMatch[];
    prefill: ClientPrefill;
  }>({
    queryKey: ["new-business-client-matches", deal.id],
    queryFn: async () => {
      const res = await fetch(`/api/new-business/${deal.id}/client-matches`);
      if (!res.ok) throw new Error("Could not look for clients");
      return res.json();
    },
    enabled: looking && !deal.clientIdCode,
  });

  const link = async (code: string | null) => {
    setBusy(true);
    try {
      await setDealClient(deal.id, code);
      await qc.invalidateQueries({ queryKey: ["new-business"] });
      toast.success(
        code ? `Deal linked to ${code}` : "Client unlinked from the deal",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">
      <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        <Building2 className="size-3.5" /> Client
      </p>
      {deal.clientIdCode ? (
        <div className="flex flex-wrap items-center gap-3">
          <span>
            This deal is client{" "}
            <strong className="font-mono">{deal.clientIdCode}</strong>.
          </span>
          <Link
            href={`/clients/${encodeURIComponent(deal.clientIdCode)}`}
            className="text-xs text-brand hover:underline"
          >
            Client page
          </Link>
          <Link
            href={`/clients/${encodeURIComponent(deal.clientIdCode)}/onboarding`}
            className="text-xs text-brand hover:underline"
          >
            Onboarding
          </Link>
          <button
            type="button"
            className="text-xs text-muted-foreground hover:text-foreground"
            onClick={() => link(null)}
            disabled={busy}
          >
            Unlink
          </button>
        </div>
      ) : !looking ? (
        <div className="flex flex-wrap items-center gap-3">
          <span>Set up the client so onboarding can start (part of the close checklist).</span>
          <Button size="sm" variant="brand" onClick={() => setLooking(true)}>
            Set up client
          </Button>
        </div>
      ) : isFetching || !data ? (
        <p className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> Checking whether this
          client already exists…
        </p>
      ) : (
        <div className="space-y-2">
          {data.matches.length > 0 ? (
            <>
              <p>
                These clients look like the same company. If it is one of them,
                link it instead of creating a new one:
              </p>
              <ul className="space-y-1">
                {data.matches.map((m) => (
                  <li
                    key={m.clientIdCode}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <span className="font-mono font-semibold">
                      {m.clientIdCode}
                    </span>
                    <span>{m.clientName}</span>
                    <span className="text-xs text-muted-foreground">
                      {m.clientStatus} · {REASON[m.reason]}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7"
                      onClick={() => link(m.clientIdCode)}
                      disabled={busy}
                    >
                      Link
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-muted-foreground">
              No existing client matches this deal.
            </p>
          )}
          <Button
            size="sm"
            variant={data.matches.length ? "outline" : "brand"}
            onClick={() => setCreating(true)}
            disabled={busy}
          >
            Create a new client
          </Button>
        </div>
      )}
      {creating && data && (
        <NewClientDialog
          open={creating}
          onOpenChange={setCreating}
          prefill={data?.prefill}
          onCreated={async (code) => {
            await setDealClient(deal.id, code);
            await qc.invalidateQueries({ queryKey: ["new-business"] });
          }}
        />
      )}
    </div>
  );
}
