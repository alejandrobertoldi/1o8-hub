import { describe, expect, it } from "vitest";
import { accessChecklistTitle, buildAccessChecklistDocHtml, googleDocIdFrom, isAccessChecklistName } from "./access-checklist";
import { buildWelcomeEmail } from "./welcome-email";

describe("access checklist doc", () => {
  it("mirrors the checklist the team sends", () => {
    const html = buildAccessChecklistDocHtml("Acme <Co>");
    for (const t of ["PURPOSE", "ACCESS", "PAID MEDIA", "WEBSITE / CMS", "BRAND ASSETS", "GUIDES + SUPPORT", "analytics@1o8.agency", "251576439049474"]) expect(html).toContain(t);
    expect(html).toContain("Acme &lt;Co&gt;");
    expect(accessChecklistTitle("Merkato")).toBe("1O8 Access Checklist - Merkato");
  });
  it("recognises the team's existing docs", () => {
    for (const n of ["108 Merkato Access Checklist", "1O8 Access Checklist - BE", "Mission Access Checklist for 1o8"]) expect(isAccessChecklistName(n)).toBe(true);
    expect(isAccessChecklistName("Brand Guidelines")).toBe(false);
  });
  it("reads doc ids from links", () => {
    expect(googleDocIdFrom("https://docs.google.com/document/d/1qFnXOxDDGOYIKSJeESgnpdjd7IICqNbJXBWfWTOTEtM/edit?usp=sharing")).toBe("1qFnXOxDDGOYIKSJeESgnpdjd7IICqNbJXBWfWTOTEtM");
    expect(googleDocIdFrom("not a link")).toBeNull();
  });
  it("links the doc from the welcome email only when given", () => {
    const base = { clientName: "Acme", team: [] };
    expect(buildWelcomeEmail(base).html).not.toContain("Access Checklist doc");
    expect(buildWelcomeEmail({ ...base, accessChecklistUrl: "https://docs.google.com/document/d/x/edit" }).html).toContain("your Access Checklist doc");
  });
});

describe("access checklist by service", () => {
  it("a photo / video client isn't asked for ad, analytics or Shopify access", () => {
    const html = buildAccessChecklistDocHtml("Shoot Co", { "Service: Photo/Video": "x" });
    for (const gone of ["Google Analytics", "Google Ads", "Meta Business Manager", "Shopify", "GUIDES + SUPPORT", "PAID MEDIA"]) expect(html).not.toContain(gone);
    for (const kept of ["BRAND ASSETS", "CREATIVE ASSETS", "Full product catalog"]) expect(html).toContain(kept);
  });
  it("asks for everything while no service is checked", () => {
    const html = buildAccessChecklistDocHtml("New Co");
    for (const k of ["Google Analytics", "Google Ads", "Shopify", "GUIDES + SUPPORT"]) expect(html).toContain(k);
  });
  it("the welcome email follows the same services", () => {
    const { html } = buildWelcomeEmail({ clientName: "Mail Co", team: [], rawData: { "Service: Email Setup": "x" } });
    expect(html).toContain("Email lists");
    expect(html).not.toContain("Google Ads");
  });
});
