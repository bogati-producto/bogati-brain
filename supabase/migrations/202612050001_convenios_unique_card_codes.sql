begin;

create or replace function public.convenios_card_codes(details jsonb)
returns setof text
language sql immutable
set search_path = pg_catalog
as $$
 select upper(regexp_replace(benefit->>'code', '^[[:space:]]+|[[:space:]]+$', '', 'g')) collate "C"
 from jsonb_array_elements(coalesce(details->'benefits', '[]'::jsonb)) as benefits(benefit)
 where benefit->>'code' ~ '[^[:space:]]'
   and (
     benefit->>'mode' in ('gift', 'pick')
     or (not (benefit ? 'mode') and (
       details->>'type' = 'Pick & Gift'
       or (details->>'type' = 'Gift Card'
         and ltrim(coalesce(benefit->>'title', '')) !~* '^orden[[:space:]]+de[[:space:]]+consumo'
         and ltrim(coalesce(details->>'title', '')) !~* '^orden[[:space:]]+de[[:space:]]+consumo')
     ))
   );
$$;

create or replace function public.convenios_enforce_card_codes()
returns trigger
language plpgsql volatile
set search_path = pg_catalog
as $$
declare
 requested text[];
begin
 if new.id = 'directory' or new.value #>> '{activity,0,action}' in ('archive', 'delete', 'return', 'revise') then
   return new;
 end if;

 select array_agg(code) into requested
 from public.convenios_card_codes(new.value #> '{versions,-1,details}') as codes(code);
 if requested is null then
   return new;
 end if;

 -- Use a separate query after acquiring the lock so concurrent writers see prior commits.
 perform pg_advisory_xact_lock(20481205, 1);
 if exists (select 1 from unnest(requested) as codes(code) group by code collate "C" having count(*) > 1)
    or exists (
      select 1
      from public.convenios_store as other
      cross join lateral jsonb_array_elements(coalesce(other.value->'versions', '[]'::jsonb)) as versions(version)
      cross join lateral public.convenios_card_codes(version->'details') as used(code)
      where other.id <> new.id and used.code collate "C" = any(requested)
    ) then
   raise exception using errcode = 'PT409', message = 'convenios_code_conflict';
 end if;
 return new;
end;
$$;

revoke all on function public.convenios_card_codes(jsonb), public.convenios_enforce_card_codes() from public, anon, authenticated;
grant execute on function public.convenios_card_codes(jsonb), public.convenios_enforce_card_codes() to service_role;
drop trigger if exists convenios_unique_card_codes on public.convenios_store;
create trigger convenios_unique_card_codes
before insert or update of value on public.convenios_store
for each row execute function public.convenios_enforce_card_codes();

commit;
