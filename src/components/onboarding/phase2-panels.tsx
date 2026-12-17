"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FileText, FolderOpen, Loader2, RefreshCw, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type Meta = Record<string, unknown> | null;
const str = (m: Meta, k: string) => (m && typeof m[k] === "string" ? (m[k] as string) : null);

function usePost(clientIdCode: string, path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const res = await fetch(`/api/clients/${encodeURIComponent(clientIdCode)}/onboarding/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed (${res.status})`);
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["onboarding", clientIdCode] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

const pill = "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold";
const outlinePill = `${pill} border border-border text-foreground/80 hover:border-brand/60`;

/** Access Checklist: create (or find) the doc in Drive, link one by hand, share it with the client. */
export function AccessChecklistPanel({
  clientIdCode,
  metadata,
  contacts,
}: {
  clientIdCode: string;
  metadata: Meta;
  contacts: string[];
}) {
  const post = usePost(clientIdCode, "access_checklist");
  const [link, setLink] = useState("");
  const [picked, setPicked] = useState<string[] | null>(null);
  const url = str(metadata, "url");
  const folder = str(metadata, "folderUrl");
  const sharedWith = Array.isArray(metadata?.sharedWith) ? (metadata.sharedWith as string[]) : [];
  const notShared = contacts.filter((c) => !sharedWith.includes(c.toLowerCase()));
  const selected = picked ?? notShared;

  return (
    <div className="mt-2 space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer" className={`${pill} bg-brand text-brand-foreground hover:opacity-90`}>
            <FileText className="size-3.5" /> {str(metadata, "name") ?? "Open the Access Checklist"}
          </a>
        ) : (
          <Button size="sm" className="h-8 gap-1.5" disabled={post.isPending} onClick={() => post.mutate({}, { onSuccess: (d) => toast.success(d.created ? "Checklist created in Drive" : "Found the client's existing checklist") })}>
            {post.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <FileText className="size-3.5" />}
            Create in Drive
          </Button>
        )}
        {folder && (
          <a href={folder} target="_blank" rel="noopener noreferrer" className={outlinePill}>
            <FolderOpen className="size-3.5" /> Onboarding &amp; Access folder <ExternalLink className="size-3" />
          </a>
        )}
      </div>
      {!url && (
        <>
          <p className="text-[11px] text-muted-foreground">
            The hub reuses a checklist already in the client&apos;s folder; otherwise it creates one from the standard 1O8 checklist. Then strike what doesn&apos;t apply to the scope.
          </p>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              post.mutate({ docUrl: link }, { onSuccess: () => setLink("") });
            }}
          >
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="Checklist elsewhere? Paste its Google Doc link"
              className="h-8 flex-1 rounded-md border bg-background px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-[var(--brand)]"
            />
            <Button type="submit" size="sm" variant="outline" className="h-8" disabled={!link.trim() || post.isPending}>
              Link
            </Button>
          </form>
        </>
      )}
      {url && (
        <div className="space-y-1.5 rounded-lg border border-border/60 bg-background/40 p-3">
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Share with the client (edit access)</p>
          {sharedWith.length > 0 && <p className="text-xs text-muted-foreground">Shared with {sharedWith.join(", ")}. The welcome email links the doc.</p>}
          {notShared.length > 0 ? (
            <>
              {notShared.map((c) => (
                <label key={c} className="flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    className="size-3.5 accent-[var(--brand)]"
                    checked={selected.includes(c)}
                    onChange={(e) => setPicked(e.target.checked ? [...selected, c] : selected.filter((x) => x !== c))}
                  />
                  {c}
                </label>
              ))}
              <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={selected.length === 0 || post.isPending} onClick={() => post.mutate({ share: selected }, { onSuccess: () => { toast.success("Shared"); setPicked(null); } })}>
                {post.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Share2 className="size-3.5" />}
                Share with {selected.length} contact{selected.length === 1 ? "" : "s"}
              </Button>
            </>
          ) : (
            sharedWith.length === 0 && <p className="text-xs text-amber-600">No client contacts on the profile yet: add them in the client&apos;s profile, or share it from Drive.</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Store Signed Contract: open the Contracts & SOWs folder and check it has the contract. */
export function ContractPanel({ clientIdCode, metadata }: { clientIdCode: string; metadata: Meta }) {
  const post = usePost(clientIdCode, "store_contract");
  const folder = str(metadata, "folderUrl");
  const files = Array.isArray(metadata?.files) ? (metadata.files as string[]) : [];
  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {folder ? (
          <a href={folder} target="_blank" rel="noopener noreferrer" className={outlinePill}>
            <FolderOpen className="size-3.5" /> Contracts &amp; SOWs folder <ExternalLink className="size-3" />
          </a>
        ) : (
          <span className="text-xs text-muted-foreground">Create the Drive folders first.</span>
        )}
        {folder && (
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5"
            disabled={post.isPending}
            onClick={() =>
              post.mutate({ checkContract: true }, { onSuccess: (d) => (d.status === "completed" ? toast.success(`Found ${d.files.length} file(s)`) : toast.message("The folder is still empty")) })
            }
          >
            {post.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Check the folder
          </Button>
        )}
      </div>
      {files.length > 0 && <p className="text-[11px] text-muted-foreground">In the folder: {files.join(", ")}</p>}
    </div>
  );
}

/** Create Slack Channel: paste the channel link (or #name). */
export function SlackChannelPanel({ clientIdCode, metadata }: { clientIdCode: string; metadata: Meta }) {
  const post = usePost(clientIdCode, "slack_channel");
  const [value, setValue] = useState("");
  const current = str(metadata, "slackUrl");
  return (
    <div className="mt-2 space-y-1.5">
      {current && (
        <p className="text-xs">
          Channel:{" "}
          {current.startsWith("http") ? (
            <a href={current} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand hover:underline">
              {current}
            </a>
          ) : (
            <span className="font-semibold">{current}</span>
          )}
        </p>
      )}
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          post.mutate({ slackUrl: value }, { onSuccess: () => setValue("") });
        }}
      >
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={current ? "Change the channel link" : "Paste the channel link or #channel-name"}
          className="h-8 flex-1 rounded-md border bg-background px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-[var(--brand)]"
        />
        <Button type="submit" size="sm" variant="outline" className="h-8" disabled={!value.trim() || post.isPending}>
          {post.isPending ? <Loader2 className="size-3.5 animate-spin" /> : "Link"}
        </Button>
      </form>
    </div>
  );
}
