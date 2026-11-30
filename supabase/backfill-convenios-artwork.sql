-- Run after the migration and deployment of the private artwork endpoint.
begin;

do $$
declare
 offer record;
 version jsonb;
 updated_versions jsonb;
 photo text;
 photo_id text;
begin
 for offer in
  select id,value from public.convenios_store
  where id <> 'directory' and value::text like '%data:image/jpeg;base64,%'
  for update
 loop
  updated_versions := '[]'::jsonb;
  for version in select jsonb_array_elements(offer.value->'versions')
  loop
   photo := version#>>'{details,artwork}';
   if left(photo, 23) = 'data:image/jpeg;base64,' then
    photo_id := encode(sha256(convert_to(photo,'UTF8')),'hex');
    insert into public.convenios_artwork (id,jpeg) values (photo_id,photo)
    on conflict (id) do nothing;
    version := jsonb_set(version,'{details,artwork}',to_jsonb(photo_id));
   end if;
   updated_versions := updated_versions || jsonb_build_array(version);
  end loop;
  update public.convenios_store
  set value = jsonb_set(offer.value,'{versions}',updated_versions)
  where id=offer.id;
 end loop;
end
$$;

commit;
