-- 107_capture_production_hostname_validator.sql

create or replace function public.is_valid_domain_hostname(p_hostname text)
returns boolean
language plpgsql
immutable
strict
parallel safe
set search_path = ''
as $$
declare
  v_label text;
  v_labels text[];
begin
  if length(p_hostname) < 4 or length(p_hostname) > 253 then
    return false;
  end if;

  if p_hostname <> lower(p_hostname) then
    return false;
  end if;

  if position('.' in p_hostname) = 0 then
    return false;
  end if;

  v_labels := string_to_array(p_hostname, '.');

  if cardinality(v_labels) < 2 then
    return false;
  end if;

  foreach v_label in array v_labels loop
    if length(v_label) < 1 or length(v_label) > 63 then
      return false;
    end if;

    if left(v_label, 1) !~ '^[a-z0-9]$' then
      return false;
    end if;

    if right(v_label, 1) !~ '^[a-z0-9]$' then
      return false;
    end if;

    if v_label ~ '[^a-z0-9-]' then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

revoke all on function public.is_valid_domain_hostname(text) from public;
revoke execute on function public.is_valid_domain_hostname(text) from anon;
grant execute on function public.is_valid_domain_hostname(text) to authenticated;
grant execute on function public.is_valid_domain_hostname(text) to service_role;

alter table public.tenant_domains
  drop constraint if exists tenant_domains_hostname_strong_check;
alter table public.tenant_domains
  add constraint tenant_domains_hostname_strong_check
  check (public.is_valid_domain_hostname(normalized_hostname));
