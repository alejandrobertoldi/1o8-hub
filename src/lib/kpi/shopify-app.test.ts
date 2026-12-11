import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const secrets = new Map<string, string>();
vi.mock("./secrets", () => ({
  readSecret: async (k: string) => secrets.get(k) ?? null,
  secretInfo: async (k: string) => (secrets.has(k) ? { updatedAt: new Date() } : null),
  saveSecret: async () => {},
  deleteSecret: async () => {},
}));

import { shopifyApp } from "./shopify";

describe("shopifyApp", () => {
  beforeEach(() => {
    secrets.clear();
    vi.stubEnv("SHOPIFY_CLIENT_ID", "env-id");
    vi.stubEnv("SHOPIFY_CLIENT_SECRET", "env-secret");
    vi.stubEnv("SHOPIFY_SHOP", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("uses the store's own app when it has one", async () => {
    secrets.set("shopify-app:soulo.myshopify.com", JSON.stringify({ clientId: "own", clientSecret: "s" }));
    expect((await shopifyApp("soulo.myshopify.com"))?.clientId).toBe("own");
  });
  it("never sends another store to the env app (its link would be invalid)", async () => {
    expect(await shopifyApp("soulo.myshopify.com")).toBeNull();
  });
  it("keeps the env app for the store already connected through it", async () => {
    secrets.set("shopify:elk-9957.myshopify.com", "token");
    expect((await shopifyApp("elk-9957.myshopify.com"))?.clientId).toBe("env-id");
  });
  it("uses SHOPIFY_SHOP to name the env app's store when set", async () => {
    vi.stubEnv("SHOPIFY_SHOP", "ELK-9957.myshopify.com");
    expect((await shopifyApp("elk-9957.myshopify.com"))?.clientId).toBe("env-id");
    expect(await shopifyApp("soulo.myshopify.com")).toBeNull();
  });
});
