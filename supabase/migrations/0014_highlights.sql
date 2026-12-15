-- Highlights and personal notes on books.
--
-- highlights  quotes, notes and bookmarks attached to a work (and optionally a specific read).
--             Text or note must be non-empty. Deleting a read keeps the highlight with
--             read_id cleared; deleting the work deletes its highlights.

create type public.highlight_kind as enum ('highlight', 'note', 'bookmark');

create table public.highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  work_id uuid not null,
  read_id uuid,
  kind public.highlight_kind not null default 'highlight',
  text text check (char_length(text) <= 8000),
  note text check (char_length(note) <= 8000),
  location text check (char_length(location) <= 120),
  tags text[] not null default '{}' check (cardinality(tags) <= 12),
  favourite boolean not null default false,
  source text not null default 'manual' check (source in ('manual', 'kindle', 'koreader', 'import')),
  source_hash text check (char_length(source_hash) <= 128),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint highlights_has_content check (
    coalesce(char_length(btrim(text)), 0) > 0
    or coalesce(char_length(btrim(note)), 0) > 0
  ),
  constraint highlights_work_id_user_id_fkey foreign key (work_id, user_id)
    references public.works (id, user_id) on delete cascade,
  constraint highlights_read_id_user_id_fkey foreign key (read_id, user_id)
    references public.reads (id, user_id) on delete set null (read_id)
);

comment on table public.highlights is
  'Quotes, notes and bookmarks saved by the reader on their books. Private to the owner.';

create index highlights_user_id_created_at_idx
  on public.highlights (user_id, created_at desc);
create index highlights_work_id_created_at_idx
  on public.highlights (work_id, created_at desc);
create unique index highlights_user_id_source_hash_key
  on public.highlights (user_id, source_hash)
  where source_hash is not null;

create trigger highlights_set_updated_at
  before update on public.highlights
  for each row execute function public.set_updated_at();

alter table public.highlights enable row level security;

create policy "highlights_select_own" on public.highlights
  for select to authenticated using (user_id = (select auth.uid()));
create policy "highlights_insert_own" on public.highlights
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "highlights_update_own" on public.highlights
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "highlights_delete_own" on public.highlights
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on table public.highlights from anon, authenticated;
grant select, insert, update, delete on table public.highlights
  to authenticated, service_role;
