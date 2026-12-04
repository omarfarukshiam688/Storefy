-- 095_delivery_settings.sql
create table if not exists public.tenant_delivery_settings (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  inside_city_charge numeric(10,2) not null default 0,
  nearby_charge numeric(10,2) not null default 0,
  outside_city_charge numeric(10,2) not null default 0,
  city_location text,
  nearby_locations text[] not null default '{}',
  currency text not null default 'BDT',
  updated_at timestamptz not null default now()
);

alter table public.tenant_delivery_settings enable row level security;

create policy "tenant_delivery_settings_select" on public.tenant_delivery_settings
  for select using (public.is_tenant_member(tenant_id));
create policy "tenant_delivery_settings_insert" on public.tenant_delivery_settings
  for insert with check (public.is_tenant_admin(tenant_id));
create policy "tenant_delivery_settings_update" on public.tenant_delivery_settings
  for update using (public.is_tenant_admin(tenant_id)) with check (public.is_tenant_admin(tenant_id));

alter table public.orders add column if not exists delivery_zone text;
