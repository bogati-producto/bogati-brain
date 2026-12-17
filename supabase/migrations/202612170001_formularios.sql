begin;
create table if not exists public.survey_campaigns (
 uid text primary key,
 revision bigint not null default 0,
 value jsonb not null,
 summary jsonb not null
);
alter table public.survey_campaigns enable row level security;
revoke all on public.survey_campaigns from public, anon, authenticated;
grant select, insert, update on public.survey_campaigns to service_role;
insert into public.survey_campaigns(uid,value,summary)
values ('testeo',jsonb_build_object('key',gen_random_uuid()::text || gen_random_uuid()::text,
 'team','[]'::jsonb,'sessions','{}'::jsonb,'entries','[]'::jsonb,'supervisors','[]'::jsonb,'active',false),
 '{"supervisors":[],"entries":[],"active":false}'::jsonb)
on conflict(uid) do nothing;
commit;
