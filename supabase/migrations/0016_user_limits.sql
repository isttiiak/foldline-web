-- Limits per reader: how many rows and cover photos one account can keep.
--
-- Far above what a person needs; they stop one account from filling the database
-- or the storage. Only adding beyond a limit is refused (SQLSTATE 54000): rows that
-- are already there can always be read, changed and deleted.

-- Counts the owner's rows once per insert statement. The limit is the trigger's
-- argument. Every table here has an index that starts with user_id.
create function public.enforce_user_row_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_limit constant bigint := tg_argv[0]::bigint;
  v_user uuid;
  v_rows bigint;
begin
  for v_user in select distinct n.user_id from new_rows n loop
    execute format(
      'select count(*) from (select 1 from %I.%I t where t.user_id = $1 limit $2) r',
      tg_table_schema,
      tg_table_name
    )
    into v_rows
    using v_user, v_limit + 1;
    if v_rows > v_limit then
      raise exception 'limit of % rows reached for %', v_limit, tg_table_name
        using errcode = '54000';
    end if;
  end loop;
  return null;
end;
$$;

comment on function public.enforce_user_row_limit() is
  'Refuses inserts that take a reader past the row limit given as the trigger argument.';

revoke execute on function public.enforce_user_row_limit() from public, anon, authenticated;

create trigger works_user_limit
  after insert on public.works referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('10000');
create trigger authors_user_limit
  after insert on public.authors referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('20000');
create trigger work_authors_user_limit
  after insert on public.work_authors referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('50000');
create trigger editions_user_limit
  after insert on public.editions referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('20000');
create trigger reads_user_limit
  after insert on public.reads referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('20000');
create trigger progress_events_user_limit
  after insert on public.progress_events referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('100000');
create trigger reading_goals_user_limit
  after insert on public.reading_goals referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('500');
create trigger tags_user_limit
  after insert on public.tags referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('500');
create trigger work_tags_user_limit
  after insert on public.work_tags referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('50000');
create trigger shelves_user_limit
  after insert on public.shelves referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('500');
create trigger shelf_items_user_limit
  after insert on public.shelf_items referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('50000');
create trigger custom_statuses_user_limit
  after insert on public.custom_statuses referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('100');
create trigger custom_fields_user_limit
  after insert on public.custom_fields referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('100');
create trigger copies_user_limit
  after insert on public.copies referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('20000');
-- The existing user_id index on loans only holds open loans.
create index loans_user_id_all_idx on public.loans (user_id);
create trigger loans_user_limit
  after insert on public.loans referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('20000');
create trigger highlights_user_limit
  after insert on public.highlights referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('20000');
create trigger automation_rules_user_limit
  after insert on public.automation_rules referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('100');
create trigger undo_entries_user_limit
  after insert on public.undo_entries referencing new table as new_rows
  for each statement execute function public.enforce_user_row_limit('50');

-- Cover photos. The upload policy cannot count storage.objects itself (it would call
-- itself), so this helper does, for the signed-in reader only.
create function public.can_add_cover()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) < 1000
  from storage.objects o
  where o.bucket_id = 'covers'
    and (storage.foldername(o.name))[1] = (select auth.uid())::text;
$$;

comment on function public.can_add_cover() is
  'Whether the signed-in reader is below the limit of 1,000 cover photos.';

revoke execute on function public.can_add_cover() from public, anon;
grant execute on function public.can_add_cover() to authenticated;

drop policy "covers_insert_own" on storage.objects;
create policy "covers_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.can_add_cover())
  );
