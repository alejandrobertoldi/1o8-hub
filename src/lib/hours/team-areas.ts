/**
 * Hours "teams" are the area columns of the Team org chart (Creative, Web,
 * Paid Media, Email, Accounts…). Pure: takes the flat seat list.
 */

export type AreaSeat = { id: string; area: string | null; parentId: string | null; person: { id: string; name?: string | null; email?: string | null } | null };

/** Display order, as the team reads it. */
export const HOURS_TEAMS = [
  { key: "creative", label: "Creative" },
  { key: "web", label: "Web" },
  { key: "paid_media", label: "Paid Media" },
  { key: "email", label: "Email" },
  { key: "accounts", label: "Accounts" },
  { key: "strategy", label: "Strategy" },
  { key: "leadership", label: "Leadership" },
  { key: "none", label: "No team" },
] as const;

export type HoursTeamKey = (typeof HOURS_TEAMS)[number]["key"];

/** Org chart areas that count as a team; anything else above them is leadership. */
const TEAM_AREAS = new Set<string>(["creative", "web", "paid_media", "email", "accounts", "strategy"]);

/** Directory departments → team, for people who have no seat in the org chart. */
const DEPT_TEAM: Record<string, HoursTeamKey> = {
  creative: "creative",
  design: "creative",
  social_media: "creative",
  web: "web",
  seo: "web",
  data: "web",
  paid_media: "paid_media",
  ppc: "paid_media",
  email: "email",
  account_management: "accounts",
  project_management: "accounts",
  finance: "leadership",
  hr: "leadership",
  admin: "leadership",
};

/** The team a seat sits in: the nearest team area at or above it. */
function seatTeam(seatId: string, byId: Map<string, AreaSeat>): HoursTeamKey {
  for (let s = byId.get(seatId); s; s = s.parentId ? byId.get(s.parentId) : undefined) {
    if (s.area && TEAM_AREAS.has(s.area)) return s.area as HoursTeamKey;
  }
  return "leadership";
}

/**
 * Resolves each person's team from their highest seat (closest to the top),
 * so an owner who also covers a team seat stays in Leadership. People with
 * no seat fall back to their first mapped directory department.
 */
export function teamResolver(seats: AreaSeat[], departmentsOf: (userId: string) => string[] = () => []) {
  const byId = new Map(seats.map((s) => [s.id, s]));
  const depth = (s: AreaSeat) => {
    let d = 0;
    for (let p = s.parentId ? byId.get(s.parentId) : undefined; p && d < 50; p = p.parentId ? byId.get(p.parentId) : undefined) d++;
    return d;
  };
  const top = new Map<string, { seat: AreaSeat; depth: number }>();
  for (const s of seats) {
    if (!s.person) continue;
    const d = depth(s);
    const cur = top.get(s.person.id);
    if (!cur || d < cur.depth) top.set(s.person.id, { seat: s, depth: d });
  }
  return (userId: string): HoursTeamKey => {
    const mine = top.get(userId);
    if (mine) return seatTeam(mine.seat.id, byId);
    for (const d of departmentsOf(userId)) if (DEPT_TEAM[d]) return DEPT_TEAM[d];
    return "none";
  };
}

/** Groups people into the teams, in display order, skipping empty ones. */
export function groupByTeam(userIds: string[], teamOf: (userId: string) => HoursTeamKey) {
  return HOURS_TEAMS.map((t) => ({ key: t.key as string, label: t.label as string, userIds: userIds.filter((id) => teamOf(id) === t.key) })).filter(
    (t) => t.userIds.length > 0,
  );
}

/**
 * The person heading each team area: whoever holds the topmost seat of that
 * area (the column's head card). Areas whose head seat is open are left out.
 */
export function areaHeads(seats: AreaSeat[]): Map<string, { id: string; name: string; email: string | null }> {
  const byId = new Map(seats.map((s) => [s.id, s]));
  const heads = new Map<string, { id: string; name: string; email: string | null }>();
  for (const s of seats) {
    if (!s.area || !TEAM_AREAS.has(s.area) || heads.has(s.area)) continue;
    const parent = s.parentId ? byId.get(s.parentId) : undefined;
    if (parent?.area === s.area) continue;
    if (s.person) heads.set(s.area, { id: s.person.id, name: s.person.name ?? "—", email: s.person.email ?? null });
  }
  return heads;
}
