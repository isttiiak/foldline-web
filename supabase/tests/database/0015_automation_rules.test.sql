begin;

create extension if not exists pgtap with schema extensions;

select plan(10);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test');

select has_table('public', 'automation_rules', 'automation_rules exists');
select is(
  (select relrowsecurity from pg_class where oid = 'public.automation_rules'::regclass),
  true,
  'RLS is enabled on automation_rules'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}',
  true
);

select lives_ok(
  $$insert into public.automation_rules (id, name, trigger, conditions, action)
    values ('aa000000-0000-0000-0000-000000000001',
            'Shelve finished reads',
            'read_state_changed',
            '{"state": "finished"}',
            '{"type": "add_to_shelf", "shelfId": "a1000000-0000-0000-0000-000000000001"}')$$,
  'user A can create an automation rule'
);
select throws_ok(
  $$insert into public.automation_rules (name, trigger, action)
    values ('   ', 'book_added', '{}')$$,
  '23514', null, 'blank rule name is refused'
);
select throws_ok(
  $$insert into public.automation_rules (name, trigger, action)
    values ('Bad trigger', 'unknown_event', '{}')$$,
  '23514', null, 'unknown trigger is refused'
);
select throws_ok(
  $$insert into public.automation_rules (name, trigger, conditions, action)
    values ('Bad conditions', 'book_added', '[]', '{}')$$,
  '23514', null, 'non-object conditions are refused'
);
select lives_ok(
  $$update public.automation_rules set enabled = false
    where id = 'aa000000-0000-0000-0000-000000000001'$$,
  'user A can toggle their rule'
);

select set_config(
  'request.jwt.claims',
  '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}',
  true
);
select is(
  (select count(*)::int from public.automation_rules),
  0,
  'user B cannot see user A''s automation rules'
);
select is_empty(
  $$update public.automation_rules set name = 'B' returning 1$$,
  'user B cannot update user A''s automation rules'
);
select is_empty(
  $$delete from public.automation_rules returning 1$$,
  'user B cannot delete user A''s automation rules'
);

select * from finish();
rollback;
