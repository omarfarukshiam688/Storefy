import { describe, it, expect, beforeEach, afterEach } from "vitest";

const saved: Record<string, string | undefined> = {};

function setEnv(values: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(values)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

function restore() {
  for (const k of Object.keys(saved)) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
}

describe("env validation", () => {
  beforeEach(() => {
    setEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
      NEXT_PUBLIC_SITE_URL: "https://example.com",
      SUPABASE_SERVICE_ROLE_KEY: "service-key",
      EMAIL_PROVIDER: undefined,
    });
  });
  afterEach(restore);

  it("valid environment passes", async () => {
    const { validatePublicEnv, validateServerEnv } = await import("../lib/env");
    expect(() => validatePublicEnv()).not.toThrow();
    expect(() => validateServerEnv()).not.toThrow();
  });

  it("missing public var throws with name", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    const { validatePublicEnv } = await import("../lib/env");
    try {
      validatePublicEnv();
      throw new Error("expected throw");
    } catch (e) {
      const msg = (e as Error).message;
      expect(msg).toContain("NEXT_PUBLIC_SUPABASE_URL");
      expect(msg).not.toContain("anon-key");
    }
  });

  it("missing server secret throws with name", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const { validateServerEnv } = await import("../lib/env");
    try {
      validateServerEnv();
      throw new Error("expected throw");
    } catch (e) {
      const msg = (e as Error).message;
      expect(msg).toContain("SUPABASE_SERVICE_ROLE_KEY");
      expect(msg).not.toContain("service-key");
    }
  });

  it("optional integrations omitted passes", async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.EMAIL_API_KEY;
    const { validateServerEnv } = await import("../lib/env");
    expect(() => validateServerEnv()).not.toThrow();
  });

  it("error messages never include secret values", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
    const { validatePublicEnv } = await import("../lib/env");
    try {
      validatePublicEnv();
    } catch (e) {
      const msg = (e as Error).message;
      expect(msg).not.toContain("anon-key");
    }
  });
});
