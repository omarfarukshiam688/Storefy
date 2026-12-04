import { z } from 'zod';
import { isValidDistrictKey } from '@/lib/delivery/locations';

const chargeSchema = z
  .number()
  .min(0, 'Delivery charge cannot be negative')
  .max(999999.99, 'Delivery charge is too high')
  .refine((value) => Number.isFinite(value), 'Invalid delivery charge');

export const deliverySettingsSchema = z.object({
  city_location: z
    .string()
    .min(1, 'Please select a city')
    .max(255, 'City name is too long'),
  inside_city_charge: chargeSchema,
  nearby_charge: chargeSchema,
  outside_city_charge: chargeSchema,
  nearby_locations: z
    .array(z.string().min(1, 'Invalid location'))
    .min(0, 'At least one location is required for Nearby Areas')
    .max(50, 'Too many nearby locations selected')
    .refine((locations) => new Set(locations).size === locations.length, {
      message: 'Duplicate locations are not allowed',
    })
    .refine(
      (locations) => locations.every((key) => isValidDistrictKey(key)),
      { message: 'One or more selected locations are invalid' }
    ),
  currency: z
    .string()
    .length(3, 'Currency code must be 3 characters (e.g., BDT)')
    .toUpperCase()
    .default('BDT'),
});

export type DeliverySettingsInput = z.infer<typeof deliverySettingsSchema>;
