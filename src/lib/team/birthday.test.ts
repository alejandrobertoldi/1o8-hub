import { describe, expect, it } from "vitest";
import { birthdayInYear, formatBirthday, normalizeBirthday } from "./birthday";

describe("birthdays", () => {
  it("normalizes month-day and rejects impossible dates", () => {
    expect(normalizeBirthday("6-4")).toBe("06-04");
    expect(normalizeBirthday("12-27")).toBe("12-27");
    expect(normalizeBirthday("02-30")).toBeNull();
    expect(normalizeBirthday("13-01")).toBeNull();
    expect(normalizeBirthday("1990-06-04")).toBeNull();
    expect(normalizeBirthday(null)).toBeNull();
  });
  it("formats for people", () => {
    expect(formatBirthday("06-04")).toBe("June 4");
    expect(formatBirthday(null)).toBeNull();
  });
  it("places it in a year, Feb 29 falling back to Feb 28", () => {
    expect(birthdayInYear("12-27", 2026)).toBe("2026-12-27");
    expect(birthdayInYear("02-29", 2026)).toBe("2026-02-28");
    expect(birthdayInYear("02-29", 2028)).toBe("2028-02-29");
  });
});
