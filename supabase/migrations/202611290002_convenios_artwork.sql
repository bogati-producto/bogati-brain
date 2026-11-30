begin;

create table if not exists public.convenios_artwork (
 id text primary key check (id ~ '^[0-9a-f]{64}$'),
 jpeg text not null check (left(jpeg, 23) = 'data:image/jpeg;base64,' and octet_length(jpeg) <= 65559)
);

alter table public.convenios_artwork enable row level security;
revoke all on table public.convenios_artwork from public, anon, authenticated, service_role;
grant select, insert on table public.convenios_artwork to service_role;

commit;
