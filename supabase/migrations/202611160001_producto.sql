-- Producto: datos privados; Horeca no se modifica.
create table if not exists public.producto_store (
 id text primary key check (id in ('catalog','access')),
 revision bigint not null default 0,
 value jsonb not null,
 updated_at timestamptz not null default now()
);
alter table public.producto_store enable row level security;
revoke all on public.producto_store from anon, authenticated;
grant select, insert, update on public.producto_store to service_role;
