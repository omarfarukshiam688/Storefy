import { z } from "zod";
import { isValidHostname } from "@/lib/domains/hostname";

export const addDomainSchema = z.object({
  hostname: z.string().min(1).max(253).refine((val) => isValidHostname(val), {
    message: "Invalid hostname format",
  }),
});

export const setPrimarySchema = z.object({
  is_primary: z.literal(true),
});

export const domainIdParamSchema = z.string().uuid();

export type AddDomainInput = z.infer<typeof addDomainSchema>;
export type SetPrimaryInput = z.infer<typeof setPrimarySchema>;

export function validateAddDomain(body: unknown): AddDomainInput {
  return addDomainSchema.parse(body);
}

export function validateSetPrimary(body: unknown): SetPrimaryInput {
  return setPrimarySchema.parse(body);
}

export function validateDomainId(id: string): string {
  return domainIdParamSchema.parse(id);
}