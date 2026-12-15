-- Automation rules engine.
--
-- automation_rules  user-created shelf and tag rules (e.g. when a book tagged X
--                   is marked finished, place it on manual shelf Y or add tag Z).
--                   No notifications or nudges. Rule logic runs in TypeScript.

create table public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  trigger text not null check (trigger in ('read_state_changed', 'book_tagged', 'book_added')),
  conditions jsonb not null default '{}'::jsonb
    check (jsonb_typeof(conditions) = 'object' and pg_column_size(conditions) <= 4000),
  action jsonb not null
    check (jsonb_typeof(action) = 'object' and pg_column_size(action) <= 4000),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.automation_rules is
  'User-created rules for automatically shelving or tagging books. Private to the owner.';

create index automation_rules_user_id_enabled_idx
  on public.automation_rules (user_id, enabled);

create trigger automation_rules_set_updated_at
  before update on public.automation_rules
  for each row execute function public.set_updated_at();

alter table public.automation_rules enable row level security;

create policy "automation_rules_select_own" on public.automation_rules
  for select to authenticated using (user_id = (select auth.uid()));
create policy "automation_rules_insert_own" on public.automation_rules
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "automation_rules_update_own" on public.automation_rules
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "automation_rules_delete_own" on public.automation_rules
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on table public.automation_rules from anon, authenticated;
grant select, insert, update, delete on table public.automation_rules
  to authenticated, service_role;
