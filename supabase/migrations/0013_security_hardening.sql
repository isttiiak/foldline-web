-- Security hardening: bound user-writable JSONB/array/text columns against storage
-- exhaustion and revoke unnecessary write privileges from anon on public.profiles.

alter table public.profiles
  add constraint profiles_settings_shape
    check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 8000),
  add constraint profiles_timezone_length
    check (char_length(timezone) <= 100);

alter table public.works
  add constraint works_field_locks_bounds
    check (cardinality(field_locks) <= 50 and pg_column_size(field_locks) <= 2000);

alter table public.editions
  add constraint editions_field_locks_bounds
    check (cardinality(field_locks) <= 50 and pg_column_size(field_locks) <= 2000),
  add constraint editions_provider_ids_size
    check (pg_column_size(provider_ids) <= 4000);

alter table public.authors
  add constraint authors_provider_ids_size
    check (pg_column_size(provider_ids) <= 4000);

-- Keep SELECT for the scheduled keepalive check; anon never writes profiles.
revoke insert, update, delete, truncate, references, trigger
  on table public.profiles from anon;
