-- Synthetic baseline: the deployed diaries table predates the repo migrations.
create table public.diaries (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null default auth.uid() references auth.users (id),
  title text not null,
  date date not null default current_date,
  content jsonb not null default '{}'::jsonb,
  excerpt text,
  img text,
  alt text,
  mood text,
  tag text,
  weather text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.diaries to service_role;
