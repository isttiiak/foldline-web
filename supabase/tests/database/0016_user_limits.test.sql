begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test');

-- Every table a reader can fill has its limit (profiles hold one row each).
select results_eq(
  $$select c.relname::text collate "default", convert_from(trim(trailing '\x00'::bytea from t.tgargs), 'UTF8')
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    where t.tgfoid = 'public.enforce_user_row_limit'::regproc
    order by c.relname::text collate "C"$$,
  $$values
    ('authors', '20000'),
    ('automation_rules', '100'),
    ('copies', '20000'),
    ('custom_fields', '100'),
    ('custom_statuses', '100'),
    ('editions', '20000'),
    ('highlights', '20000'),
    ('loans', '20000'),
    ('progress_events', '100000'),
    ('reading_goals', '500'),
    ('reads', '20000'),
    ('shelf_items', '50000'),
    ('shelves', '500'),
    ('tags', '500'),
    ('undo_entries', '50'),
    ('work_authors', '50000'),
    ('work_tags', '50000'),
    ('works', '10000')$$,
  'each table has the limit it should'
);
select is_empty(
  $$select c.relname::text
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id' and not a.attisdropped
    where n.nspname = 'public' and c.relkind = 'r'
      and not exists (
        select 1 from pg_trigger t
        where t.tgrelid = c.oid and t.tgfoid = 'public.enforce_user_row_limit'::regproc
      )$$,
  'no user-owned table is without a limit'
);

-- Files already there, just below the limit.
insert into storage.objects (bucket_id, name)
select 'covers', '11111111-1111-1111-1111-111111111111/' || i || '.webp'
from generate_series(1, 999) i;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}',
  true
);

select lives_ok(
  $$insert into public.tags (name) select 'tag ' || i from generate_series(1, 500) i$$,
  'user A can fill up to the limit in one go'
);
select throws_ok(
  $$insert into public.tags (name) values ('one more')$$,
  '54000', null, 'the next one is refused'
);
select is(
  (select count(*) from public.tags), 500::bigint, 'and nothing was added'
);
select lives_ok(
  $$insert into public.shelves (name) values ('Kept')$$,
  'other tables are not affected'
);
select lives_ok(
  $$delete from public.tags where name = 'tag 1'$$, 'at the limit, rows can be deleted'
);
select lives_ok(
  $$insert into public.tags (name) values ('room again')$$, 'which makes room for another'
);

select lives_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('covers', '11111111-1111-1111-1111-111111111111/1000.webp')$$,
  'user A can upload their 1,000th cover'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('covers', '11111111-1111-1111-1111-111111111111/1001.webp')$$,
  '42501', null, 'and not one more'
);

select set_config(
  'request.jwt.claims',
  '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}',
  true
);
select lives_ok(
  $$insert into public.tags (name) values ('mine')$$,
  'user A''s rows do not count for user B'
);
select lives_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('covers', '22222222-2222-2222-2222-222222222222/cover.webp')$$,
  'nor do user A''s covers'
);

-- An account that was over a limit before this migration keeps everything.
reset role;
alter table public.automation_rules disable trigger automation_rules_user_limit;
insert into public.automation_rules (user_id, name, trigger, action)
select '22222222-2222-2222-2222-222222222222', 'rule ' || i, 'book_added', '{}'
from generate_series(1, 120) i;
alter table public.automation_rules enable trigger automation_rules_user_limit;
set local role authenticated;

select lives_ok(
  $$update public.automation_rules set enabled = false$$,
  'rows over a limit can still be changed'
);
select throws_ok(
  $$insert into public.automation_rules (name, trigger, action)
    values ('another', 'book_added', '{}')$$,
  '54000', null, 'but not added to'
);

select * from finish();

rollback;
