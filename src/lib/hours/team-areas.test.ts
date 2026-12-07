import { describe, expect, it } from "vitest";
import { groupByTeam, teamResolver, type AreaSeat } from "./team-areas";

const seat = (id: string, area: string | null, parentId: string | null, person?: string): AreaSeat => ({
  id,
  area,
  parentId,
  person: person ? { id: person } : null,
});

const seats: AreaSeat[] = [
  seat("owner", "leadership", null, "aalap"),
  seat("ceo", "leadership", "owner", "jake"),
  seat("ops", "operations", "ceo"),
  seat("cd", "creative", "ops", "jason"),
  seat("cl", null, "cd", "ryan"),
  seat("des", null, "cl", "arlo"),
  seat("pml", "paid_media", "ops", "aalap"),
  seat("pms", "paid_media", "pml", "alex"),
  seat("email", "email", "ops", "tiff"),
];

describe("teamResolver", () => {
  const teamOf = teamResolver(seats, (id) => (id === "loose" ? ["seo"] : []));
  it("puts people in the area column above their seat", () => {
    expect(teamOf("jason")).toBe("creative");
    expect(teamOf("arlo")).toBe("creative");
    expect(teamOf("alex")).toBe("paid_media");
    expect(teamOf("tiff")).toBe("email");
  });
  it("keeps leadership by their highest seat", () => {
    expect(teamOf("aalap")).toBe("leadership");
    expect(teamOf("jake")).toBe("leadership");
  });
  it("falls back to departments, then No team", () => {
    expect(teamOf("loose")).toBe("web");
    expect(teamOf("ghost")).toBe("none");
  });
});

describe("groupByTeam", () => {
  it("orders teams as the team reads them and skips empty ones", () => {
    const teamOf = teamResolver(seats);
    const groups = groupByTeam(["tiff", "alex", "arlo", "aalap", "ghost"], teamOf);
    expect(groups.map((g) => g.label)).toEqual(["Creative", "Paid Media", "Email", "Leadership", "No team"]);
  });
});
