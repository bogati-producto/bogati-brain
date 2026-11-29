begin;

create table if not exists public.convenios_store (
 id text primary key,
 revision bigint not null default 0 check (revision >= 0),
 value jsonb not null,
 updated_at timestamptz not null default now(),
 check (id = 'directory' or id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
);

alter table public.convenios_store enable row level security;
revoke all on table public.convenios_store from public, anon, authenticated, service_role;
grant select, insert, update on table public.convenios_store to service_role;

commit;
