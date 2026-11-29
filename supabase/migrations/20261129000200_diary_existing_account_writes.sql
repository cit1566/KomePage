-- Remove the prior app_metadata gate in favor of authenticated owner-only writes.
-- This permits every authenticated user to write their own rows. For a strict
-- single-UID allowlist, add a forward migration after this one.
-- Disable public sign-ups in Supabase Auth settings as an additional safeguard.

alter table public.diaries enable row level security;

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

-- Restrictive policies intersect with pre-existing permissive policies so a
-- broad legacy policy cannot grant cross-user access.
create policy kome_diaries_read_scope
on public.diaries as restrictive for select to anon, authenticated
using (status = 'published' or user_id = (select auth.uid()));

create policy kome_diaries_insert_author
on public.diaries as restrictive for insert to authenticated
with check (user_id = (select auth.uid()));

create policy kome_diaries_update_author
on public.diaries as restrictive for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy kome_diaries_delete_author
on public.diaries as restrictive for delete to authenticated
using (user_id = (select auth.uid()));
