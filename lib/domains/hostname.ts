const HOSTNAME_REGEX = /^(?=.{1,253}$)(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const RESERVED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "broadcasthost",
  "local",
  "internal",
  "test",
  "example",
  "invalid",
]);

const STOREFY_PLATFORM_DOMAINS = new Set([
  "storefy.io",
  "storefy.com",
  "app.storefy.io",
  "dashboard.storefy.io",
  "api.storefy.io",
]);

export function normalizeHostname(input: string): string {
  if (input == null) return "";
  let value = String(input).trim().toLowerCase();
  if (value.endsWith(".")) value = value.slice(0, -1);
  return value;
}

export function isValidHostname(hostname: string): boolean {
  // Reject URLs, paths, query strings, fragments, ports BEFORE normalization
  const raw = String(hostname ?? "").trim();
  if (!raw) return false;
  if (raw.includes("://") || raw.includes("/") || raw.includes("?") || raw.includes("#")) return false;
  if (raw.includes(":") && !raw.startsWith("[")) return false; // Port (but allow IPv6)
  
  const h = normalizeHostname(hostname);
  if (!h) return false;
  if (RESERVED_HOSTNAMES.has(h)) return false;
  if (STOREFY_PLATFORM_DOMAINS.has(h)) return false;
  // Check if it's a subdomain of Storefy platform domains
  for (const platformDomain of STOREFY_PLATFORM_DOMAINS) {
    if (h.endsWith(`.${platformDomain}`)) return false;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return false;
  return HOSTNAME_REGEX.test(h);
}

export function classifyHostname(hostname: string): "apex" | "www" | null {
  const h = normalizeHostname(hostname);
  if (!isValidHostname(h)) return null;
  const labels = h.split(".");
  if (labels.length < 2) return null;
  // Reject arbitrary subdomains: only apex or www.<apex> allowed
  if (labels.length === 2) return "apex";
  if (labels.length === 3 && labels[0] === "www") return "www";
  return null;
}

export function isSupportedCustomHostname(hostname: string): boolean {
  return classifyHostname(hostname) !== null;
}

export function getVerificationRecordName(hostname: string): string {
  const normalized = normalizeHostname(hostname);
  return `_storefy-verification.${normalized}`;
}

export function getVerificationRecordValue(challenge: string): string {
  return challenge;
}
