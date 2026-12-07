export const defaults = {
  currency: "BDT",
  locale: "en",
  timezone: "UTC",
  storefrontPath: "/store",
  platformPath: "/platform",
  adminPath: "/admin",
} as const;

export type Defaults = typeof defaults;
