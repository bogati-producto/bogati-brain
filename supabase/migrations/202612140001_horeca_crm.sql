create table if not exists public.horeca_crm_store (
 id text primary key check (id = 'crm'),
 revision bigint not null default 0,
 value jsonb not null,
 updated_at timestamptz not null default now()
);
alter table public.horeca_crm_store enable row level security;
revoke all on public.horeca_crm_store from public, anon, authenticated;
grant select, insert, update on public.horeca_crm_store to service_role;
insert into public.horeca_crm_store (id, value)
values ('crm', '{"contacts":[],"deals":[],"campaigns":[],"tasks":[],"history":[],"read":{}}'::jsonb)
on conflict (id) do nothing;
