import { describe, it, expect } from "vitest";
import {
  normalizeHostname,
  isValidHostname,
  classifyHostname,
  isSupportedCustomHostname,
  getVerificationRecordName,
  getVerificationRecordValue,
} from "@/lib/domains/hostname";

describe("hostname normalization", () => {
  it("normalizes lowercase", () => {
    expect(normalizeHostname("EXAMPLE.COM")).toBe("example.com");
  });

  it("trims whitespace", () => {
    expect(normalizeHostname("  example.com  ")).toBe("example.com");
  });

  it("strips trailing dot", () => {
    expect(normalizeHostname("example.com.")).toBe("example.com");
  });

  it("handles empty input", () => {
    expect(normalizeHostname("")).toBe("");
    expect(normalizeHostname(null as any)).toBe("");
  });
});

describe("isValidHostname", () => {
  it("accepts valid apex domain", () => {
    expect(isValidHostname("example.com")).toBe(true);
  });

  it("accepts valid www domain", () => {
    expect(isValidHostname("www.example.com")).toBe(true);
  });

  it("rejects empty string", () => {
    expect(isValidHostname("")).toBe(false);
  });

  it("rejects URLs", () => {
    expect(isValidHostname("https://example.com")).toBe(false);
    expect(isValidHostname("http://example.com")).toBe(false);
  });

  it("rejects paths", () => {
    expect(isValidHostname("example.com/path")).toBe(false);
  });

  it("rejects query strings", () => {
    expect(isValidHostname("example.com?foo=bar")).toBe(false);
  });

  it("rejects fragments", () => {
    expect(isValidHostname("example.com#section")).toBe(false);
  });

  it("rejects ports", () => {
    expect(isValidHostname("example.com:3000")).toBe(false);
  });

  it("normalizes trailing dot", () => {
    expect(isValidHostname("example.com.")).toBe(true);
  });

  it("rejects reserved hostnames", () => {
    expect(isValidHostname("localhost")).toBe(false);
    expect(isValidHostname("test")).toBe(false);
    expect(isValidHostname("example")).toBe(false);
    expect(isValidHostname("invalid")).toBe(false);
  });

  it("rejects Storefy platform domains", () => {
    expect(isValidHostname("storefy.io")).toBe(false);
    expect(isValidHostname("app.storefy.io")).toBe(false);
    expect(isValidHostname("dashboard.storefy.io")).toBe(false);
  });

  it("rejects subdomains of Storefy platform domains", () => {
    expect(isValidHostname("myshop.storefy.io")).toBe(false);
    expect(isValidHostname("custom.app.storefy.io")).toBe(false);
  });

  it("rejects IP addresses", () => {
    expect(isValidHostname("192.168.1.1")).toBe(false);
    expect(isValidHostname("127.0.0.1")).toBe(false);
  });

  it("rejects invalid labels", () => {
    expect(isValidHostname("-example.com")).toBe(false);
    expect(isValidHostname("example-.com")).toBe(false);
    expect(isValidHostname("exa_mple.com")).toBe(false);
  });
});

describe("classifyHostname", () => {
  it("returns apex for two-label domain", () => {
    expect(classifyHostname("example.com")).toBe("apex");
  });

  it("returns www for www subdomain", () => {
    expect(classifyHostname("www.example.com")).toBe("www");
  });

  it("returns null for invalid hostname", () => {
    expect(classifyHostname("invalid")).toBeNull();
  });

  it("returns null for subdomains other than www", () => {
    expect(classifyHostname("shop.example.com")).toBeNull();
    expect(classifyHostname("api.example.com")).toBeNull();
  });

  it("returns null for single label", () => {
    expect(classifyHostname("localhost")).toBeNull();
  });
});

describe("isSupportedCustomHostname", () => {
  it("returns true for apex", () => {
    expect(isSupportedCustomHostname("example.com")).toBe(true);
  });

  it("returns true for www", () => {
    expect(isSupportedCustomHostname("www.example.com")).toBe(true);
  });

  it("returns false for invalid", () => {
    expect(isSupportedCustomHostname("invalid")).toBe(false);
  });

  it("returns false for subdomain", () => {
    expect(isSupportedCustomHostname("shop.example.com")).toBe(false);
  });
});

describe("getVerificationRecordName", () => {
  it("returns correct TXT record name", () => {
    expect(getVerificationRecordName("example.com")).toBe("_storefy-verification.example.com");
    expect(getVerificationRecordName("www.example.com")).toBe("_storefy-verification.www.example.com");
  });

  it("normalizes input", () => {
    expect(getVerificationRecordName("EXAMPLE.COM")).toBe("_storefy-verification.example.com");
  });
});

describe("getVerificationRecordValue", () => {
  it("returns the challenge as-is", () => {
    expect(getVerificationRecordValue("test-challenge")).toBe("test-challenge");
  });
});