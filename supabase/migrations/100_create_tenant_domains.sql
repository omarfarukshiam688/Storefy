-- 100_create_tenant_domains.sql
-- Forward-only migration: provider-independent tenant domain records.
-- NOT applied to Production by this task. Apply manually via Supabase Dashboard.

create table public.tenant_domains (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  normalized_hostname text not null check (normalized_hostname = lower(normalized_hostname)),
  hostname_type text not null check (hostname_type in ('apex', 'www')),
  ownership_status text not null default 'pending' check (ownership_status in ('pending', 'verified', 'failed', 'expired')),
  connection_status text not null default 'pending' check (connection_status in ('pending', 'connected', 'failed', 'disabled', 'removed')),
  dns_status text not null default 'pending' check (dns_status in ('pending', 'valid', 'invalid', 'unknown')),
  ssl_status text not null default 'pending' check (ssl_status in ('pending', 'ready', 'failed')),
  is_primary boolean not null default false,
  domain_group_id uuid,
  verification_token_hash text,
  verification_expires_at timestamptz,
  verified_at timestamptz,
  connected_at timestamptz,
  ssl_ready_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenant_domains_hostname_global_unique unique (normalized_hostname)
);

-- Only one primary domain per tenant.
create unique index if not exists tenant_domains_one_primary_per_tenant
  on public.tenant_domains (tenant_id)
  where is_primary = true and removed_at is null;

create index if not exists tenant_domains_tenant_id_idx on public.tenant_domains (tenant_id);
create index if not exists tenant_domains_hostname_idx on public.tenant_domains (normalized_hostname);
create index if not exists tenant_domains_group_idx on public.tenant_domains (domain_group_id);

drop trigger if exists set_tenant_domains_updated_at on public.tenant_domains;
create trigger set_tenant_domains_updated_at before update on public.tenant_domains for each row execute function public.set_updated_at();

alter table public.tenant_domains enable row level security;

create policy "Tenant admins can manage their domains"
  on public.tenant_domains for all to authenticated
  using (public.is_tenant_admin(tenant_id)) with check (public.is_tenant_admin(tenant_id));

create policy "Tenant members can read their domains"
  on public.tenant_domains for select to authenticated
  using (public.is_tenant_member(tenant_id));

create policy "Super admins can manage all domains"
  on public.tenant_domains for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
