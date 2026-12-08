import { describe, it, expect } from "vitest";
import { validateAddDomain, validateSetPrimary, validateDomainId, AddDomainInput, SetPrimaryInput } from "@/lib/domains/validation";

describe("validateAddDomain", () => {
  it("accepts valid apex domain", () => {
    const input = { hostname: "example.com" };
    expect(validateAddDomain(input)).toEqual(input);
  });

  it("accepts valid www domain", () => {
    const input = { hostname: "www.example.com" };
    expect(validateAddDomain(input)).toEqual(input);
  });

  it("rejects empty hostname", () => {
    expect(() => validateAddDomain({ hostname: "" })).toThrow();
  });

  it("rejects URLs", () => {
    expect(() => validateAddDomain({ hostname: "https://example.com" })).toThrow();
  });

  it("rejects paths", () => {
    expect(() => validateAddDomain({ hostname: "example.com/path" })).toThrow();
  });

  it("rejects ports", () => {
    expect(() => validateAddDomain({ hostname: "example.com:3000" })).toThrow();
  });

  it("rejects reserved hostnames", () => {
    expect(() => validateAddDomain({ hostname: "localhost" })).toThrow();
    expect(() => validateAddDomain({ hostname: "test" })).toThrow();
  });

  it("rejects Storefy platform domains", () => {
    expect(() => validateAddDomain({ hostname: "storefy.io" })).toThrow();
    expect(() => validateAddDomain({ hostname: "app.storefy.io" })).toThrow();
  });

  it("accepts valid subdomain format (rejected at service layer)", () => {
    const input = { hostname: "shop.example.com" };
    expect(validateAddDomain(input)).toEqual(input);
  });

  it("rejects IP addresses", () => {
    expect(() => validateAddDomain({ hostname: "192.168.1.1" })).toThrow();
  });
});

describe("validateSetPrimary", () => {
  it("accepts is_primary: true", () => {
    const input = { is_primary: true };
    expect(validateSetPrimary(input)).toEqual(input);
  });

  it("rejects missing is_primary", () => {
    expect(() => validateSetPrimary({})).toThrow();
  });

  it("rejects is_primary: false", () => {
    expect(() => validateSetPrimary({ is_primary: false })).toThrow();
  });
});

describe("validateDomainId", () => {
  it("accepts valid UUID", () => {
    const id = "123e4567-e89b-12d3-a456-426614174000";
    expect(validateDomainId(id)).toBe(id);
  });

  it("rejects invalid UUID", () => {
    expect(() => validateDomainId("not-a-uuid")).toThrow();
  });

  it("rejects empty string", () => {
    expect(() => validateDomainId("")).toThrow();
  });
});