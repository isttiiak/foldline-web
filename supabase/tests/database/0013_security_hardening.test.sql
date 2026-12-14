begin;

create extension if not exists pgtap with schema extensions;

select plan(22);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}',
  true
);

-- profiles.settings and profiles.timezone
select lives_ok(
  $$update public.profiles set settings = '{"rating_scale": "ten"}', timezone = 'Asia/Dhaka'
    where id = '11111111-1111-1111-1111-111111111111'$$,
  'valid profile settings object and timezone are accepted'
);
select throws_ok(
  $$update public.profiles set settings = '[]'
    where id = '11111111-1111-1111-1111-111111111111'$$,
  '23514', null, 'profiles.settings must be a jsonb object'
);
select throws_ok(
  $$update public.profiles set settings = (
      select jsonb_object_agg(i::text, md5(i::text)) from generate_series(1, 250) i
    )
    where id = '11111111-1111-1111-1111-111111111111'$$,
  '23514', null, 'profiles.settings rejects oversized jsonb payloads'
);
select throws_ok(
  $$update public.profiles set timezone = repeat('a', 101)
    where id = '11111111-1111-1111-1111-111111111111'$$,
  '23514', null, 'profiles.timezone is at most 100 characters'
);

-- works.field_locks
select lives_ok(
  $$insert into public.works (id, title, field_locks)
    values ('a0000000-0000-0000-0000-000000000001', 'Book A', '{title,subtitle}')$$,
  'valid works.field_locks is accepted'
);
select throws_ok(
  $$update public.works set field_locks = array(select i::text from generate_series(1, 51) i)
    where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'works.field_locks allows at most 50 entries'
);
select throws_ok(
  $$update public.works set field_locks = array(
      select repeat(md5(i::text), 4) from generate_series(1, 20) i
    )
    where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'works.field_locks rejects oversized arrays'
);

-- editions.field_locks and editions.provider_ids
select lives_ok(
  $$insert into public.editions (id, work_id, format, field_locks, provider_ids)
    values (
      'e0000000-0000-0000-0000-000000000001',
      'a0000000-0000-0000-0000-000000000001',
      'paperback',
      '{publisher}',
      '{"openlibrary": {"edition": "OL1M"}}'
    )$$,
  'valid editions.field_locks and provider_ids are accepted'
);
select throws_ok(
  $$update public.editions set field_locks = array(select i::text from generate_series(1, 51) i)
    where id = 'e0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'editions.field_locks allows at most 50 entries'
);
select throws_ok(
  $$update public.editions set field_locks = array(
      select repeat(md5(i::text), 4) from generate_series(1, 20) i
    )
    where id = 'e0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'editions.field_locks rejects oversized arrays'
);
select throws_ok(
  $$update public.editions set provider_ids = (
      select jsonb_object_agg(i::text, md5(i::text)) from generate_series(1, 150) i
    )
    where id = 'e0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'editions.provider_ids rejects oversized jsonb payloads'
);

-- authors.provider_ids
select lives_ok(
  $$insert into public.authors (id, name, provider_ids)
    values ('b0000000-0000-0000-0000-000000000001', 'Author A', '{"openlibrary": "OL1A"}')$$,
  'valid authors.provider_ids is accepted'
);
select throws_ok(
  $$update public.authors set provider_ids = (
      select jsonb_object_agg(i::text, md5(i::text)) from generate_series(1, 150) i
    )
    where id = 'b0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'authors.provider_ids rejects oversized jsonb payloads'
);

-- anon privileges on public.profiles
reset role;
select ok(
  has_table_privilege('anon', 'public.profiles', 'select'),
  'anon retains select privilege on profiles for keepalive'
);
select ok(
  not has_table_privilege('anon', 'public.profiles', 'insert'),
  'anon has no insert privilege on profiles'
);
select ok(
  not has_table_privilege('anon', 'public.profiles', 'update'),
  'anon has no update privilege on profiles'
);
select ok(
  not has_table_privilege('anon', 'public.profiles', 'delete'),
  'anon has no delete privilege on profiles'
);
select ok(
  not has_table_privilege('anon', 'public.profiles', 'truncate'),
  'anon has no truncate privilege on profiles'
);

set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);

select is_empty('select id from public.profiles', 'anon sees no profiles');
select throws_ok(
  $$insert into public.profiles (id) values ('33333333-3333-3333-3333-333333333333')$$,
  '42501', null, 'anon cannot insert into profiles'
);
select throws_ok(
  $$update public.profiles set display_name = 'x'$$,
  '42501', null, 'anon cannot update profiles'
);
select throws_ok(
  $$delete from public.profiles$$,
  '42501', null, 'anon cannot delete from profiles'
);

select * from finish();
rollback;
