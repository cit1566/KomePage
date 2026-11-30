begin;

create table public.interest_issues (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  title text not null,
  url text not null default '',
  note text not null default '',
  category text not null default '일반',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint interest_issues_title_check
    check (char_length(title) <= 120 and title ~ '[^[:space:]]'),
  constraint interest_issues_url_check
    check (char_length(url) <= 2048 and (url = '' or (
      url ~* '^https?://[^/?#@[:space:][:cntrl:]]+([/?#]|$)'
      and url !~ '[[:space:][:cntrl:]]'
      and strpos(url, chr(92)) = 0
    ))),
  constraint interest_issues_note_check
    check (char_length(note) <= 1000),
  constraint interest_issues_category_check
    check (category in ('일반', '기술', '산업', '사회', '문화'))
);

create index interest_issues_owner_created_idx
  on public.interest_issues (user_id, created_at desc);

create function public.set_interest_issue_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger interest_issues_set_updated_at
before update on public.interest_issues
for each row execute function public.set_interest_issue_updated_at();

revoke all on function public.set_interest_issue_updated_at()
  from public, anon, authenticated;

alter table public.interest_issues enable row level security;
revoke all on table public.interest_issues from public, anon, authenticated;
grant select, delete on table public.interest_issues to authenticated;
grant insert (id, title, url, note, category),
      update (title, url, note, category)
  on table public.interest_issues to authenticated;

create policy interest_issues_select_own on public.interest_issues
  for select to authenticated using (user_id = (select auth.uid()));
create policy interest_issues_insert_own on public.interest_issues
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy interest_issues_update_own on public.interest_issues
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy interest_issues_delete_own on public.interest_issues
  for delete to authenticated using (user_id = (select auth.uid()));

commit;
