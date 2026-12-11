import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/onboarding/create-asana-project", () => ({ asanaFetch: vi.fn() }));
import { nextManualSyncAt, runAsanaSync, type AsanaSyncDeps } from "./asana-sync";
import type { AsanaApiTask, AsanaTaskRow } from "./asana-map";

const task = (gid: string, assigneeEmail: string | null = "a@marketfoundry.agency"): AsanaApiTask => ({
  gid, name: `t${gid}`, completed: false, due_on: null, permalink_url: `u${gid}`,
  assignee: assigneeEmail ? { gid: "1", name: "A", email: assigneeEmail } : null,
  memberships: [{ project: { gid: "p", name: "SOP_SC_US | Sopreme" } }],
});

function deps(pages: { data: AsanaApiTask[]; next: string | null }[]): AsanaSyncDeps & { calls: Record<string, unknown[]> } {
  const calls: Record<string, unknown[]> = { fetchPage: [], upsert: [], closeMissing: [] };
  let i = 0;
  return {
    calls,
    fetchPage: vi.fn(async (offset: string | null) => { calls.fetchPage.push(offset); const p = pages[i++]; return { data: p.data, nextOffset: p.next }; }),
    upsert: vi.fn(async (rows: AsanaTaskRow[]) => { calls.upsert.push(rows.map((r) => r.gid)); }),
    closeMissing: vi.fn(async (gids: string[]) => { calls.closeMissing.push(gids); return 2; }),
  };
}

describe("runAsanaSync", () => {
  it("follows pagination, upserts every page, closes rows not seen", async () => {
    const d = deps([{ data: [task("1"), task("2")], next: "off1" }, { data: [task("3")], next: null }]);
    const res = await runAsanaSync(d);
    expect(d.calls.fetchPage).toEqual([null, "off1"]);
    expect(d.calls.upsert).toEqual([["1", "2"], ["3"]]);
    expect(d.calls.closeMissing).toEqual([["1", "2", "3"]]);
    expect(res).toEqual({ open: 3, pages: 2, closed: 2, linked: 0 });
  });

  it("stores unassigned tasks too (filtering happens at read time)", async () => {
    const d = deps([{ data: [task("1", null)], next: null }]);
    await runAsanaSync(d);
    expect(d.calls.upsert).toEqual([["1"]]);
  });

  it("refuses to close out when the run fetched nothing", async () => {
    const d = deps([{ data: [], next: null }]);
    await expect(runAsanaSync(d)).rejects.toThrow(/zero open tasks/i);
    expect(d.closeMissing).not.toHaveBeenCalled();
  });

  it("does not close out when a later page fails", async () => {
    const d = deps([{ data: [task("1")], next: "off1" }]);
    (d.fetchPage as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => ({ data: [task("1")], nextOffset: "off1" }))
      .mockImplementationOnce(async () => { throw new Error("Asana API 429"); });
    await expect(runAsanaSync(d)).rejects.toThrow("429");
    expect(d.closeMissing).not.toHaveBeenCalled();
  });

  it("stops after the page safety cap", async () => {
    const d = deps(Array.from({ length: 60 }, (_, k) => ({ data: [task(String(k))], next: `o${k}` })));
    await expect(runAsanaSync(d)).rejects.toThrow(/page cap/i);
    expect(d.closeMissing).not.toHaveBeenCalled();
  });

  it("links each client to the project most of its tasks live in", async () => {
    const inProject = (gid: string, project: { gid: string; name: string }): AsanaApiTask => ({
      ...task(gid),
      memberships: [{ project: { gid: "rep", name: "AAA - 1o8 Agency Reporting" } }, { project }, { project: { gid: "team", name: "1o8 | Internal Creative Team" } }],
    });
    const kss = { gid: "kss-main", name: "KSS | K9 Sport Sack" };
    const d = deps([{ data: [inProject("1", kss), inProject("2", kss), inProject("3", { gid: "kss-old", name: "KSS - Old launch" }), inProject("4", { gid: "x", name: "1o8 | Internal Creative Team" })], next: null }]);
    const link = vi.fn(async (projects: Map<string, string>) => projects.size);
    const res = await runAsanaSync({ ...d, knownClientCodes: async () => new Set(["KSS"]), linkClientProjects: link });
    expect(link).toHaveBeenCalledWith(new Map([["KSS", "kss-main"]]));
    expect(res.linked).toBe(1);
  });
});

describe("nextManualSyncAt", () => {
  const at = new Date("2026-12-11T15:00:00Z");
  it("is null when never attempted", () => {
    expect(nextManualSyncAt({ lastAttemptAt: null, lastSuccessAt: null, lastError: null })).toBeNull();
  });
  it("opens an hour after a successful run", () => {
    expect(nextManualSyncAt({ lastAttemptAt: at, lastSuccessAt: at, lastError: null })?.toISOString()).toBe("2026-12-11T16:00:00.000Z");
  });
  it("opens after 10 minutes when the last run failed", () => {
    const before = new Date("2026-12-11T12:00:00Z");
    expect(nextManualSyncAt({ lastAttemptAt: at, lastSuccessAt: before, lastError: "boom" })?.toISOString()).toBe("2026-12-11T15:10:00.000Z");
  });
});
