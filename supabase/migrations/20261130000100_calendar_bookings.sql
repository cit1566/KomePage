begin;

create schema calendar_private;
revoke all on schema calendar_private from public, anon, authenticated, service_role;
create table calendar_private.editors (user_id uuid primary key);
revoke all on table calendar_private.editors from public, anon, authenticated, service_role;
alter table calendar_private.editors enable row level security;

-- The signed-in identity comes from Supabase Auth; membership is DB-owned and can be revoked immediately.
create function public.calendar_can_edit() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from calendar_private.editors e where e.user_id = auth.uid());
$$;
revoke all on function public.calendar_can_edit() from public, anon, authenticated, service_role;
grant execute on function public.calendar_can_edit() to authenticated;

-- This table contains public display metadata only. Hermes execution configuration is never persisted here.
create table public.calendar_bookings (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 100 and title = btrim(title)),
  description text check (char_length(description) <= 500),
  starts_on date not null check (starts_on between date '0001-01-01' and date '9999-12-31'),
  starts_at time(0) check (starts_at < time '24:00' and extract(second from starts_at) = 0),
  recurrence text not null check (recurrence in ('none', 'weekly')),
  ends_on date check (ends_on is null or (recurrence = 'weekly' and ends_on between starts_on and date '9999-12-31')),
  source text not null default 'manual' check (source in ('manual', 'hermes'))
);
alter table public.calendar_bookings enable row level security;
revoke all on table public.calendar_bookings from public, anon, authenticated, service_role;
grant select on table public.calendar_bookings to anon, authenticated;
grant insert (id, title, description, starts_on, starts_at, recurrence, ends_on),
      update (title, description, starts_on, starts_at, recurrence, ends_on), delete
  on table public.calendar_bookings to authenticated;

create policy calendar_public_read on public.calendar_bookings for select to anon, authenticated using (true);
create policy calendar_editor_insert on public.calendar_bookings for insert to authenticated
  with check (source = 'manual' and (select public.calendar_can_edit()));
create policy calendar_editor_update on public.calendar_bookings for update to authenticated
  using (source = 'manual' and (select public.calendar_can_edit()))
  with check (source = 'manual' and (select public.calendar_can_edit()));
create policy calendar_editor_delete on public.calendar_bookings for delete to authenticated
  using (source = 'manual' and (select public.calendar_can_edit()));

-- An operator applies one complete, approved snapshot at a time over a private SQL connection.
create function calendar_private.replace_hermes_snapshot(snapshot jsonb) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if jsonb_typeof(snapshot) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Expected a calendar snapshot array';
  end if;
  if jsonb_array_length(snapshot) > 100 then
    raise exception using errcode = '22023', message = 'Calendar snapshot too large';
  end if;
  if exists (
    select 1 from jsonb_array_elements(snapshot) as elements(row)
    where jsonb_typeof(row) <> 'object'
       or row - array['id', 'title', 'description', 'starts_on', 'starts_at'] <> '{}'::jsonb
       or not (row ?& array['id', 'title', 'starts_on', 'starts_at'])
       or jsonb_typeof(row -> 'id') <> 'string'
       or jsonb_typeof(row -> 'title') <> 'string'
       or jsonb_typeof(row -> 'starts_on') <> 'string'
       or jsonb_typeof(row -> 'starts_at') <> 'string'
       or (row ? 'description' and jsonb_typeof(row -> 'description') not in ('string', 'null'))
  ) then
    raise exception using errcode = '22023', message = 'Unexpected calendar snapshot fields';
  end if;

  lock table public.calendar_bookings in share row exclusive mode;
  if exists (
    select 1 from jsonb_to_recordset(snapshot) as incoming(id uuid)
    join public.calendar_bookings b using (id) where b.source = 'manual'
  ) then
    raise exception using errcode = '23505', message = 'Calendar snapshot ID conflicts with a manual event';
  end if;

  insert into public.calendar_bookings as b (id, title, description, starts_on, starts_at, recurrence, source)
    select id, title, description, starts_on, starts_at, 'weekly', 'hermes'
    from jsonb_to_recordset(snapshot) as incoming(id uuid, title text, description text, starts_on date, starts_at time)
  on conflict (id) do update set title = excluded.title, description = excluded.description,
    starts_on = excluded.starts_on, starts_at = excluded.starts_at
  where (b.title, b.description, b.starts_on, b.starts_at) is distinct from
    (excluded.title, excluded.description, excluded.starts_on, excluded.starts_at);

  delete from public.calendar_bookings b where b.source = 'hermes' and not exists (
    select 1 from jsonb_to_recordset(snapshot) as incoming(id uuid) where incoming.id = b.id
  );
end;
$$;
revoke all on function calendar_private.replace_hermes_snapshot(jsonb) from public, anon, authenticated, service_role;

commit;
