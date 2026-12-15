begin;

create extension if not exists pgtap with schema extensions;

select plan(13);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test');

select has_table('public', 'highlights', 'highlights exists');
select is(
  (select relrowsecurity from pg_class where oid = 'public.highlights'::regclass),
  true,
  'RLS is enabled on highlights'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}',
  true
);
insert into public.works (id, title) values ('b0000000-0000-0000-0000-000000000001', 'B book');

select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}',
  true
);
insert into public.works (id, title) values ('a0000000-0000-0000-0000-000000000001', 'A book');
insert into public.reads (id, work_id, state) values ('a5000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'reading');

select lives_ok(
  $$insert into public.highlights (id, work_id, read_id, kind, text, note, location, tags, favourite)
    values ('a9000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001',
            'highlight', 'A quiet passage', 'Reminds me of home', 'p. 42', array['memory', 'craft'], true)$$,
  'user A can add a highlight on their book'
);
select throws_ok(
  $$insert into public.highlights (work_id, kind, text, note)
    values ('a0000000-0000-0000-0000-000000000001', 'highlight', '   ', null)$$,
  '23514', null, 'empty highlight text and note are refused'
);
select throws_ok(
  $$insert into public.highlights (work_id, kind, text)
    values ('b0000000-0000-0000-0000-000000000001', 'highlight', 'Stolen')$$,
  '23503', null, 'user A cannot add a highlight to user B''s book'
);
select throws_ok(
  $$insert into public.highlights (work_id, kind, text, tags)
    values ('a0000000-0000-0000-0000-000000000001', 'note', 'Too many tags',
            array['1','2','3','4','5','6','7','8','9','10','11','12','13'])$$,
  '23514', null, 'more than 12 tags are refused'
);
select lives_ok(
  $$update public.highlights set note = 'Updated note', favourite = false
    where id = 'a9000000-0000-0000-0000-000000000001'$$,
  'user A can update their highlight'
);

select set_config(
  'request.jwt.claims',
  '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}',
  true
);
select is(
  (select count(*)::int from public.highlights),
  0,
  'user B cannot see user A''s highlights'
);
select is_empty(
  $$update public.highlights set note = 'Hacked' returning 1$$,
  'user B cannot update user A''s highlights'
);
select is_empty(
  $$delete from public.highlights returning 1$$,
  'user B cannot delete user A''s highlights'
);

select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}',
  true
);
delete from public.reads where id = 'a5000000-0000-0000-0000-000000000001';
select is(
  (select read_id from public.highlights where id = 'a9000000-0000-0000-0000-000000000001'),
  null::uuid,
  'deleting a read keeps the highlight and clears read_id'
);
delete from public.highlights where id = 'a9000000-0000-0000-0000-000000000001';
select is(
  (select count(*)::int from public.highlights),
  0,
  'user A can delete their highlight'
);
select is(
  (select count(*)::int from public.works),
  1,
  'deleting a highlight leaves the book untouched'
);

select * from finish();
rollback;
