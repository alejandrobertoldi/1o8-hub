import { describe, expect, it } from "vitest";
import { birthdaysForCell } from "./BirthdayOverlay";

const rows = [
  { userId: "a", name: "Alejandro Bertoldi", birthday: "06-04" },
  { userId: "b", name: "Barbara McDonald", birthday: "12-27" },
];

describe("birthdaysForCell", () => {
  it("matches the day in any year", () => {
    expect(birthdaysForCell(rows, "2026-06-04").map((r) => r.userId)).toEqual(["a"]);
    expect(birthdaysForCell(rows, "2027-12-27").map((r) => r.userId)).toEqual(["b"]);
    expect(birthdaysForCell(rows, "2026-06-05")).toEqual([]);
  });
});
