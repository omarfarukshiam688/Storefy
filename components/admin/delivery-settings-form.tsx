'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { deliverySettingsSchema, type DeliverySettingsInput } from '@/lib/validation/delivery';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { DISTRICTS } from '@/lib/delivery/locations';
import { cn } from '@/lib/utils';
import { Check } from 'lucide-react';

interface DeliverySettingsFormProps {
  tenantId: string;
  initialSettings: {
    city_location: string | null;
    inside_city_charge: number;
    nearby_charge: number;
    outside_city_charge: number;
    nearby_locations: string[];
    currency: string;
  } | null;
  onSaved?: () => void;
}

function DistrictMultiSelect({
  value,
  onChange,
}: {
  value: string[];
  onChange: (keys: string[]) => void;
}) {
  const [search, setSearch] = React.useState('');

  const filtered = React.useMemo(
    () =>
      DISTRICTS.filter((d) =>
        d.label.toLowerCase().includes(search.toLowerCase())
      ),
    [search]
  );

  const isSelected = (key: string) => value.includes(key);

  const toggle = (key: string) => {
    onChange(isSelected(key) ? value.filter((k) => k !== key) : [...value, key]);
  };

  return (
    <div className="space-y-2">
      <Label htmlFor="district-search" className="text-sm font-semibold sr-only">
        Search districts
      </Label>
      <Input
        id="district-search"
        placeholder="Search districts..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="h-10"
      />
      <div className="max-h-60 overflow-y-auto rounded-lg border border-input bg-background p-2 shadow-sm">
        {filtered.length === 0 ? (
          <div className="text-xs text-muted-foreground py-2">No districts found</div>
        ) : (
          filtered.map((district) => (
            <button
              key={district.key}
              type="button"
              role="checkbox"
              aria-checked={isSelected(district.key)}
              onClick={() => toggle(district.key)}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  toggle(district.key);
                }
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-left transition-colors focus:outline-none focus:ring-2 focus:ring-ring',
                isSelected(district.key)
                  ? 'bg-violet-50 text-violet-700'
                  : 'text-slate-700 hover:bg-slate-50'
              )}
            >
              <span
                className={cn(
                  'flex h-4 w-4 items-center justify-center rounded border border-gray-300',
                  isSelected(district.key)
                    ? 'bg-violet-600 border-violet-600 text-white'
                    : 'bg-background text-transparent'
                )}
              >
                {isSelected(district.key) ? (
                  <Check className="h-3 w-3" />
                ) : null}
              </span>
              {district.label}
            </button>
          ))
        )}
      </div>
    </div>
  );
}

export function DeliverySettingsForm({
  tenantId,
  initialSettings,
  onSaved,
}: DeliverySettingsFormProps) {
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const form = useForm<DeliverySettingsInput>({
    resolver: zodResolver(deliverySettingsSchema),
    defaultValues: {
      city_location: initialSettings?.city_location || '',
      inside_city_charge: initialSettings?.inside_city_charge,
      nearby_charge: initialSettings?.nearby_charge,
      outside_city_charge: initialSettings?.outside_city_charge,
      nearby_locations: initialSettings?.nearby_locations ?? [],
      currency: initialSettings?.currency || 'BDT',
    },
  });

  const onSubmit = async (data: DeliverySettingsInput) => {
    setIsSubmitting(true);
    setServerError(null);

    try {
      const response = await fetch(
        `/api/tenants/${encodeURIComponent(tenantId)}/delivery-settings`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        setServerError(result.error || 'Failed to save delivery settings');
        setIsSubmitting(false);
        return;
      }

      toast.success('Delivery settings saved');
      setIsSubmitting(false);
      onSaved?.();
    } catch {
      setServerError('Something went wrong. Please try again.');
      setIsSubmitting(false);
    }
  };

  const nearbyLocations = form.watch('nearby_locations');

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      {serverError && (
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          {serverError}
        </div>
      )}

      {/* Inside City */}
      <section className="rounded-xl border border-border/80 bg-white/70 shadow-sm shadow-black/[0.02] backdrop-blur-sm p-5 lg:p-6">
        <div className="flex items-start gap-3 mb-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
            <span className="text-sm font-bold">1</span>
          </div>
          <div>
            <h2 className="text-base font-semibold">Inside City</h2>
            <p className="text-sm text-muted-foreground">
              Delivery charge for orders within your primary city. Customers in
              this city see this charge at checkout.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
          <div className="space-y-2">
            <Label htmlFor="inside_city_location">Primary city</Label>
            <select
              id="inside_city_location"
              {...form.register('city_location')}
              disabled={form.formState.isSubmitting}
              className="h-11 w-full rounded-lg border border-input bg-background px-4 text-base shadow-sm focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="">Select your city</option>
              {DISTRICTS.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                </option>
              ))}
            </select>
            {form.formState.errors.city_location && (
              <p className="text-sm font-medium text-destructive">
                {form.formState.errors.city_location.message}
              </p>
            )}
          </div>

          <div className="space-y-2 flex flex-col lg:flex-col">
            <Label htmlFor="inside_city_charge">Delivery charge</Label>
            <div className="flex items-center gap-2">
              <Input
                id="inside_city_charge"
                {...form.register('inside_city_charge', {
                  setValueAs: (v) => (v === "" ? undefined : Number(v)),
                })}
                type="number"
                min="0"
                step="0.01"
                placeholder="0"
                disabled={form.formState.isSubmitting}
                className="h-11 rounded-lg border border-input bg-background px-4 text-base shadow-sm focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent disabled:cursor-not-allowed disabled:opacity-50"
              />
              <span className="text-sm font-medium text-muted-foreground">BDT</span>
            </div>
            {form.formState.errors.inside_city_charge && (
              <p className="text-sm font-medium text-destructive">
                {form.formState.errors.inside_city_charge.message}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Set to <strong>0</strong> for free delivery within your city.
            </p>
          </div>
        </div>
      </section>

      {/* Nearby Areas */}
      <section className="rounded-xl border border-border/80 bg-white/70 shadow-sm shadow-black/[0.02] backdrop-blur-sm p-5 lg:p-6">
        <div className="flex items-start gap-3 mb-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
            <span className="text-sm font-bold">2</span>
          </div>
          <div>
            <h2 className="text-base font-semibold">Nearby Areas</h2>
            <p className="text-sm text-muted-foreground">
              Select one or more nearby districts. A single delivery charge
              applies to all selected areas.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="nearby_locations">Select nearby districts</Label>
            <DistrictMultiSelect
              value={nearbyLocations}
              onChange={(keys) => form.setValue('nearby_locations', keys)}
            />
            {form.formState.errors.nearby_locations && (
              <p className="text-sm font-medium text-destructive">
                {form.formState.errors.nearby_locations.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="nearby_charge">Delivery charge (applies to all nearby areas)</Label>
            <div className="flex items-center gap-2">
              <Input
                id="nearby_charge"
                {...form.register('nearby_charge', {
                  setValueAs: (v) => (v === "" ? undefined : Number(v)),
                })}
                type="number"
                min="0"
                step="0.01"
                placeholder="0"
                disabled={form.formState.isSubmitting}
                className="h-11 rounded-lg border border-input bg-background px-4 text-base shadow-sm focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent disabled:cursor-not-allowed disabled:opacity-50"
              />
              <span className="text-sm font-medium text-muted-foreground">BDT</span>
            </div>
            {form.formState.errors.nearby_charge && (
              <p className="text-sm font-medium text-destructive">
                {form.formState.errors.nearby_charge.message}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Set to <strong>0</strong> for free delivery to nearby areas.
            </p>
          </div>
        </div>
      </section>

      {/* Outside City */}
      <section className="rounded-xl border border-border/80 bg-white/70 shadow-sm shadow-black/[0.02] backdrop-blur-sm p-5 lg:p-6">
        <div className="flex items-start gap-3 mb-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
            <span className="text-sm font-bold">3</span>
          </div>
          <div>
            <h2 className="text-base font-semibold">Outside City</h2>
            <p className="text-sm text-muted-foreground">
              Default delivery charge for any destination not covered by Inside
              City or Nearby Areas. Acts as the catch-all zone.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="outside_city_charge">Default delivery charge</Label>
          <div className="flex items-center gap-2">
            <Input
              id="outside_city_charge"
                {...form.register('outside_city_charge', {
                  setValueAs: (v) => (v === "" ? undefined : Number(v)),
                })}
              type="number"
              min="0"
              step="0.01"
                placeholder="0"
                disabled={form.formState.isSubmitting}
              className="h-11 rounded-lg border border-input bg-background px-4 text-base shadow-sm focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent disabled:cursor-not-allowed disabled:opacity-50"
            />
            <span className="text-sm font-medium text-muted-foreground">BDT</span>
          </div>
          {form.formState.errors.outside_city_charge && (
            <p className="text-sm font-medium text-destructive">
              {form.formState.errors.outside_city_charge.message}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Set to <strong>0</strong> for free delivery outside your city.
          </p>
        </div>
      </section>

      {/* Actions */}
      <div className="flex gap-3 pt-2">
        <Button
          type="submit"
          disabled={form.formState.isSubmitting}
          className="h-11"
        >
          {isSubmitting ? 'Saving...' : 'Save delivery settings'}
        </Button>
      </div>
    </form>
  );
}
