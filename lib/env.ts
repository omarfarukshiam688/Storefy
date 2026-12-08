import { z } from "zod";

const isProd = process.env.NODE_ENV === "production";

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string({ required_error: "NEXT_PUBLIC_SUPABASE_URL is required" })
    .url("NEXT_PUBLIC_SUPABASE_URL must be a valid URL"),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z
    .string({ required_error: "NEXT_PUBLIC_SUPABASE_ANON_KEY is required" })
    .min(1, "NEXT_PUBLIC_SUPABASE_ANON_KEY is required"),
  NEXT_PUBLIC_SITE_URL: z
    .string({ required_error: "NEXT_PUBLIC_SITE_URL must be a valid URL" })
    .url("NEXT_PUBLIC_SITE_URL must be a valid URL")
    .optional()
    .default("http://localhost:3000"),
});

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z
    .string({ required_error: "SUPABASE_SERVICE_ROLE_KEY is required" })
    .min(1, "SUPABASE_SERVICE_ROLE_KEY is required"),
  EMAIL_PROVIDER: z.enum(["console", "resend"]).optional().default("console"),
  EMAIL_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
  INTERNAL_DOWNGRADE_SECRET: z.string().optional(),
  INFRA_RECONCILIATION_SECRET: z.string().optional(),
  LEGAL_CONTACT_EMAIL: z.string().optional(),
  HOSTING_PROVIDER: z.enum(["mock", "render"]).optional().default("mock"),
  RENDER_API_KEY: z.string().optional(),
  RENDER_SERVICE_ID: z.string().optional(),
  RENDER_SERVICE_HOSTNAME: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.EMAIL_PROVIDER === "resend") {
    if (!data.EMAIL_API_KEY) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["EMAIL_API_KEY"], message: "EMAIL_API_KEY is required when EMAIL_PROVIDER=resend" });
    }
    if (!data.EMAIL_FROM) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["EMAIL_FROM"], message: "EMAIL_FROM is required when EMAIL_PROVIDER=resend" });
    }
  }
  if (data.HOSTING_PROVIDER === "render") {
    if (!data.RENDER_API_KEY) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["RENDER_API_KEY"], message: "RENDER_API_KEY is required when HOSTING_PROVIDER=render" });
    }
    if (!data.RENDER_SERVICE_ID) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["RENDER_SERVICE_ID"], message: "RENDER_SERVICE_ID is required when HOSTING_PROVIDER=render" });
    }
    if (!data.RENDER_SERVICE_HOSTNAME) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["RENDER_SERVICE_HOSTNAME"], message: "RENDER_SERVICE_HOSTNAME is required when HOSTING_PROVIDER=render" });
    }
  }
});

export type PublicEnv = z.infer<typeof publicSchema>;
export type ServerEnv = z.infer<typeof serverSchema>;

function formatIssues(error: z.ZodError): string {
  return error.issues.map((i) => i.message).join("; ");
}

export function validatePublicEnv(): PublicEnv {
  const result = publicSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  });
  if (!result.success) {
    throw new Error(`Invalid environment configuration: ${formatIssues(result.error)}`);
  }
  return result.data;
}

export function validateServerEnv(): ServerEnv {
  const result = serverSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    EMAIL_API_KEY: process.env.EMAIL_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
    INTERNAL_DOWNGRADE_SECRET: process.env.INTERNAL_DOWNGRADE_SECRET,
    INFRA_RECONCILIATION_SECRET: process.env.INFRA_RECONCILIATION_SECRET,
    LEGAL_CONTACT_EMAIL: process.env.LEGAL_CONTACT_EMAIL,
  });
  if (!result.success) {
    throw new Error(`Invalid environment configuration: ${formatIssues(result.error)}`);
  }
  return result.data;
}

export const publicEnv = (): PublicEnv => validatePublicEnv();
export const serverEnv = (): ServerEnv => validateServerEnv();
