import { describe, expect, it } from "vitest";
import { buildWelcomeEmail } from "./welcome-email";
import { pickWorkEmail } from "./welcome-email-server";

describe("buildWelcomeEmail", () => {
  const base = {
    clientName: "Loam Blocks",
    contactName: "Sam",
    accountManager: { role: "Account Manager", name: "Ana Pérez", email: "ana@1o8.agency" },
    team: [
      { role: "Account Manager", name: "Ana Pérez", email: "ana@1o8.agency" },
      { role: "Paid Media", name: "Leo <b>", email: null },
    ],
  };

  it("follows the SOP sections and has no Market Foundry / Amazon content", () => {
    const { subject, html } = buildWelcomeEmail(base);
    expect(subject).toBe("Welcome to 1o8 — Your onboarding next steps");
    for (const t of ["Hi Sam,", "Discovery Call", "Access checklist", "15-day onboarding", "Your dedicated team", "analytics@1o8.agency", "251576439049474"]) {
      expect(html).toContain(t);
    }
    expect(html).toContain("My name is Ana Pérez, I'm your Account Manager");
    expect(html).not.toMatch(/amazon|marketfoundry|brand registry|portal/i);
  });

  it("escapes names and links the booking page and Drive folder when given", () => {
    const { html } = buildWelcomeEmail({ ...base, bookingUrl: "https://calendly.com/ana", driveFolderUrl: "https://drive.google.com/drive/folders/abc" });
    expect(html).toContain("Leo &lt;b&gt;");
    expect(html).toContain('href="https://calendly.com/ana"');
    expect(html).toContain('href="https://drive.google.com/drive/folders/abc"');
  });

  it("works without an Account Manager, contact or team", () => {
    const { html } = buildWelcomeEmail({ clientName: "X", team: [] });
    expect(html).toContain("Hi X,");
    expect(html).toContain("The 1o8 team");
    expect(html).not.toContain("Your dedicated team");
  });
});

describe("pickWorkEmail", () => {
  it("prefers the @1o8.agency row for a name", () => {
    const rows = [
      { name: "Ana Pérez", email: "ana@marketfoundry.agency" },
      { name: "ana pérez ", email: "ana@1o8.agency" },
      { name: "Leo", email: "leo@x.com" },
    ];
    expect(pickWorkEmail(rows, "Ana Pérez")).toBe("ana@1o8.agency");
    expect(pickWorkEmail(rows, "Leo")).toBe("leo@x.com");
    expect(pickWorkEmail(rows, "Nobody")).toBeNull();
  });
});
