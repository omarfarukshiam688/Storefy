const HOSTNAME_REGEX = /^(?=.{1,253}$)(?!-)(?:[a-z0-9-]{1,63}\.)*[a-z0-9-]{1,63}$/;

export function normalizeHostname(input: string): string {
  let value = String(input ?? "").trim().toLowerCase();
  if (value.endsWith(".")) value = value.slice(0, -1);
  // punycode/IDNA: rely on URL/URLSearchParams? Use toASCII if available
  try {
    if (typeof (URL as any).canParse === "function") {
      // no-op; keep simple
    }
  } catch {
    // ignore
  }
  return value;
}

export function isValidHostname(hostname: string): boolean {
  const h = normalizeHostname(hostname);
  if (!h) return false;
  if (h === "localhost") return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return false;
  if (h.includes("://") || h.includes("/") || h.includes("?") || h.includes("#") || h.includes(":")) return false;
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
