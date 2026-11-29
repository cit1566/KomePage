-- Single-author protection for public.diaries.
-- Apply this in the Supabase SQL Editor after reviewing existing policies.
-- Grant author status only through auth.users.app_metadata (admin-managed).

alter table public.diaries enable row level security;

-- RLS policies do not replace SQL grants; remove broad client-role grants.
revoke all privileges on table public.diaries from anon, authenticated;
grant select on table public.diaries to anon, authenticated;
grant insert, update, delete on table public.diaries to authenticated;

drop policy if exists kome_diaries_read_base on public.diaries;
drop policy if exists kome_diaries_read_scope on public.diaries;
drop policy if exists kome_diaries_insert_base on public.diaries;
drop policy if exists kome_diaries_insert_author on public.diaries;
drop policy if exists kome_diaries_update_base on public.diaries;
drop policy if exists kome_diaries_update_author on public.diaries;
drop policy if exists kome_diaries_delete_base on public.diaries;
drop policy if exists kome_diaries_delete_author on public.diaries;

-- Permissive base policies grant the app's expected operations.
create policy kome_diaries_read_base
on public.diaries as permissive for select to anon, authenticated
using (status = 'published' or user_id = (select auth.uid()));

create policy kome_diaries_insert_base
on public.diaries as permissive for insert to authenticated
with check (user_id = (select auth.uid()));

create policy kome_diaries_update_base
on public.diaries as permissive for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy kome_diaries_delete_base
on public.diaries as permissive for delete to authenticated
using (user_id = (select auth.uid()));

-- Restrictive policies intersect with every permissive policy, including any
-- pre-existing broad policy, so only an admin-marked author can write.
create policy kome_diaries_read_scope
on public.diaries as restrictive for select to anon, authenticated
using (status = 'published' or user_id = (select auth.uid()));

create policy kome_diaries_insert_author
on public.diaries as restrictive for insert to anon, authenticated
with check (
  (select auth.jwt() -> 'app_metadata' -> 'diary_author') = 'true'::jsonb
  and user_id = (select auth.uid())
);

create policy kome_diaries_update_author
on public.diaries as restrictive for update to anon, authenticated
using (
  (select auth.jwt() -> 'app_metadata' -> 'diary_author') = 'true'::jsonb
  and user_id = (select auth.uid())
)
with check (
  (select auth.jwt() -> 'app_metadata' -> 'diary_author') = 'true'::jsonb
  and user_id = (select auth.uid())
);

create policy kome_diaries_delete_author
on public.diaries as restrictive for delete to anon, authenticated
using (
  (select auth.jwt() -> 'app_metadata' -> 'diary_author') = 'true'::jsonb
  and user_id = (select auth.uid())
);
