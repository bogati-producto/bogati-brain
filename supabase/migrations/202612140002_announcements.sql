create table if not exists public.announcements_store (
 id text primary key check (id = 'announcements'),
 revision bigint not null default 0,
 value jsonb not null
);
alter table public.announcements_store enable row level security;
revoke all on public.announcements_store from public, anon, authenticated;
grant select, update on public.announcements_store to service_role;
insert into public.announcements_store (id,value)
values ('announcements','{"items":[],"receipts":{}}'::jsonb)
on conflict (id) do nothing;
