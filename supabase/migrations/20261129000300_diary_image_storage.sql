-- Draft and published images both live in a private bucket. The diary-image
-- Edge Function signs a particular diary's image after checking visibility.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'diary-images',
  'diary-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']::text[]
)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1
    from storage.buckets b
    where b.id = 'diary-images'
      and b.name = 'diary-images'
      and b.public is false
      and coalesce(to_jsonb(b) ->> 'type', 'STANDARD') = 'STANDARD'
      and b.file_size_limit = 5242880
      and b.allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp', 'image/avif']::text[]
      and b.allowed_mime_types <@ array['image/jpeg', 'image/png', 'image/webp', 'image/avif']::text[]
    for update
  ) then
    raise exception 'diary-images bucket has incompatible settings; review it before applying this migration';
  end if;
  if exists (
    select 1 from pg_catalog.pg_class
    where oid in ('storage.objects'::regclass, 'storage.buckets'::regclass)
      and not relrowsecurity
  ) then
    raise exception 'Storage row-level security must be enabled before applying the diary-images migration';
  end if;
end;
$$;

-- UUID text coming from Auth and the diary row is canonical lowercase. The
-- file UUID accepts either hex case, and neither path segment can be escaped.
create function public.kome_owned_diary_image_path(object_name text, owner_uid uuid)
returns boolean
language sql immutable strict parallel safe
set search_path = ''
as $$
  select split_part(object_name, '/', 1) = owner_uid::text
    and object_name ~ $pattern$\A[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.(jpg|png|webp|avif)\Z$pattern$
$$;

-- Prevent a broad pre-existing policy from exposing or repurposing the bucket.
create policy kome_diary_images_bucket_insert_scope
on storage.buckets as restrictive for insert to public
with check (id <> 'diary-images');

create policy kome_diary_images_bucket_update_scope
on storage.buckets as restrictive for update to public
using (id <> 'diary-images') with check (id <> 'diary-images');

create policy kome_diary_images_bucket_delete_scope
on storage.buckets as restrictive for delete to public
using (id <> 'diary-images');

-- The restrictive policy intersects all permissive policies for all roles
-- subject to RLS. Leave other buckets alone; deny both sides of UPDATE, so
-- users cannot upsert, rename, or move objects into or out of diary-images.
create policy kome_diary_images_object_owner_scope
on storage.objects as restrictive for all to public
using (
  bucket_id <> 'diary-images'
  or (owner_id = (select auth.uid()::text)
    and public.kome_owned_diary_image_path(name, (select auth.uid())))
)
with check (
  bucket_id <> 'diary-images'
  or (owner_id = (select auth.uid()::text)
    and public.kome_owned_diary_image_path(name, (select auth.uid())))
);

create policy kome_diary_images_object_update_scope
on storage.objects as restrictive for update to public
using (bucket_id <> 'diary-images') with check (bucket_id <> 'diary-images');

-- These policies supply the permissive grant for the three allowed operations.
-- The restrictive policy above imposes the ownership and path requirements.
create policy kome_diary_images_insert_own_folder
on storage.objects for insert to authenticated
with check (bucket_id = 'diary-images');

create policy kome_diary_images_select_own_folder
on storage.objects for select to authenticated
using (bucket_id = 'diary-images');

create policy kome_diary_images_delete_own_folder
on storage.objects for delete to authenticated
using (bucket_id = 'diary-images');

-- Reserve the storage: scheme: malformed managed references are not allowed.
-- Existing HTTP(S) and other unmanaged values are not rewritten.
alter table public.diaries add constraint kome_diaries_managed_image_path check (
  img is null or img !~* '^[[:space:]]*storage:' or (
    starts_with(img, 'storage://diary-images/')
    and coalesce(public.kome_owned_diary_image_path(
      substr(img, length('storage://diary-images/') + 1), user_id::uuid
    ), false)
  )
);

create unique index kome_diaries_managed_image_unique on public.diaries (img)
where starts_with(img, 'storage://diary-images/');

-- Require an existing, author-owned upload when a reference changes. A later
-- owner deletion may orphan a reference; the signer re-checks on every request.
create function public.kome_check_diary_image_attachment()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.img is not distinct from old.img and new.user_id is not distinct from old.user_id then
      return new;
    end if;
  end if;
  if starts_with(new.img, 'storage://diary-images/') and not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'diary-images'
      and o.name = substr(new.img, length('storage://diary-images/') + 1)
      and o.owner_id = new.user_id::text
  ) then
    raise exception using errcode = '23514', message = 'Managed diary image must be an existing upload owned by the diary author';
  end if;
  return new;
end;
$$;

create trigger kome_check_diary_image_attachment
before insert or update of img, user_id on public.diaries
for each row execute function public.kome_check_diary_image_attachment();

revoke execute on function public.kome_check_diary_image_attachment() from public, anon, authenticated;

-- Checks diary visibility and actual object ownership in one DB snapshot.
-- Only the service role may supply the UID verified by the Edge Function.
create function public.kome_diary_image_for_signing(diary_id uuid, viewer_uid uuid)
returns table (status text, user_id text, img text)
language sql stable
security invoker
set search_path = ''
as $$
  select d.status::text, d.user_id::text, d.img
  from public.diaries d
  join storage.objects o
    on o.bucket_id = 'diary-images'
    and o.name = substr(d.img, length('storage://diary-images/') + 1)
    and o.owner_id = d.user_id::text
  where d.id = diary_id
    and (d.status = 'published' or d.user_id = viewer_uid)
    and starts_with(d.img, 'storage://diary-images/')
    and public.kome_owned_diary_image_path(o.name, d.user_id::uuid)
$$;

revoke execute on function public.kome_diary_image_for_signing(uuid, uuid) from public, anon, authenticated;
grant execute on function public.kome_diary_image_for_signing(uuid, uuid) to service_role;
