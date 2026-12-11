begin;

create table if not exists public.development_folders (
  id uuid primary key,
  owner uuid not null,
  name text not null check (char_length(name) between 1 and 80),
  unique (id, owner)
);

create table if not exists public.development_documents (
  id uuid primary key,
  owner uuid not null,
  folder uuid,
  recipients uuid[] not null default '{}',
  title text not null,
  value jsonb not null,
  revision bigint not null check (revision > 0),
  updated_at timestamptz not null default now(),
  foreign key (folder, owner) references public.development_folders(id, owner),
  check (cardinality(recipients) <= 100 and not (owner = any(recipients)))
);

create index if not exists development_documents_owner_idx on public.development_documents(owner, updated_at desc);
create index if not exists development_documents_recipients_idx on public.development_documents using gin(recipients);
create index if not exists development_folders_owner_idx on public.development_folders(owner, name);

alter table public.development_folders enable row level security;
alter table public.development_documents enable row level security;
revoke all on public.development_folders, public.development_documents from public, anon, authenticated;
grant select, insert on public.development_folders to service_role;
grant select, insert, update, delete on public.development_documents to service_role;

commit;
notify pgrst, 'reload schema';
