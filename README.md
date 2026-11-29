# KomeDaGe

React + TypeScript + Vite diary site backed by Supabase.

## Local setup

```sh
npm ci
# Create .env.local (or keep using your ignored .env) with:
# VITE_SUPABASE_URL=your-project-url
# VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
npm run dev
```

Required browser-safe environment variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY` (Supabase publishable/anon key only; never put a service-role key in a Vite variable)

Configure the Supabase Auth email provider and add the local/deployed site URLs to the Auth redirect allow-list. Email OTP sign-in requests `shouldCreateUser: false`, so this login form does not create accounts. Disable **Allow new users to sign up** in Supabase Dashboard to prevent public self-service registration. This setting does not remove or disable other Auth users that already exist.

## Diary CRUD / single-account access

The app reads from `public.diaries` and expects the generated column shape in `src/libs/supabase/database.types.ts`. It stores paragraph text as a JSON string array, uses `status = 'published' | 'draft'`, and associates every write with the authenticated user's `user_id`.

There is no `app_metadata.diary_author` claim to configure. The current application and migration 002 require a valid authenticated session and enforce that each write is for the session's own `user_id`. **Migration 002 does not pin writes to one fixed Auth UID:** any account that can obtain an `authenticated` session can write rows it owns. The “only my account can write” result therefore assumes that the project has only the intended account and no other account can sign in. Disabling sign-ups prevents new public registrations, but existing additional accounts must be checked separately. If the database itself must enforce one exact account even if other Auth accounts exist, use the fixed-UID restrictive-policy design below.

Before enabling writes, review and apply `supabase/migrations/20261129000100_diary_single_author.sql`, then `supabase/migrations/20261129000200_diary_existing_account_writes.sql` in the Supabase SQL Editor. Migration 002 replaces the earlier claim check while retaining authenticated owner-only row operations, public published reads, and restrictive policies that narrow pre-existing permissive policies. Confirm the live `diaries` table columns and types match before applying; migrations are not run automatically by the app. If 001 was already applied, apply 002 next. If not, apply them in order.

### Check existing row ownership before applying

A valid session does not automatically make older diary rows editable: `user_id` must match the intended account's Auth UID. In the SQL Editor, replace the placeholder below locally with that account's UUID from Supabase Auth, and run the count-only query. Do not paste the UUID into chat or commit it to the repository.

```sql
with expected_owner as (
  select '<YOUR_AUTH_USER_UUID>'::uuid as user_id
)
select
  count(*) as total_diary_rows,
  count(*) filter (where d.user_id = o.user_id) as rows_owned_by_account,
  count(*) filter (where d.user_id is distinct from o.user_id) as rows_with_other_or_missing_owner
from public.diaries as d
cross join expected_owner as o;
```

If `rows_with_other_or_missing_owner` is nonzero, stop and investigate those rows before changing policies; the migrations do not reassign existing data. Keep the result to counts only when reporting it.

### Optional: pin writes to exactly one Auth UID

If the database must independently guarantee one specific account, apply a **new forward-only migration after 002**; do not edit an already-applied migration. Add three additional `RESTRICTIVE` policies for `INSERT`, `UPDATE`, and `DELETE`, scoped to `authenticated`; do not drop or replace `kome_diaries_insert_author`, `kome_diaries_update_author`, or `kome_diaries_delete_author`, because those existing policies enforce row ownership. Keep the checks distinct: the new allowlist policies check that the requesting session UID, `(select auth.uid())`, equals the allowlisted Auth UID; the existing author policies separately check that the affected row's `user_id` equals the requesting UID. For `UPDATE`, the allowlist policy checks the session UID in both `USING` and `WITH CHECK`, while the existing author policy checks row ownership in both clauses. For `INSERT`, each policy uses `WITH CHECK`; for `DELETE`, each uses `USING`. The read policies can remain unchanged, so published rows stay public and drafts stay owner-only.

Because restrictive policies are combined with the applicable permissive policies using `AND`, these additional allowlist policies narrow current write access while preserving the existing row-owner checks and public-read policy. Use the actual Auth UID only in your local SQL Editor or a local, uncommitted migration; do not share or commit it. This fixed-UID migration has not been created or applied yet.

Cover images are persisted as URLs; Storage upload is not configured.

## Verification

```sh
npm test
npm run lint
npm run build
```

### Supabase RLS integration checks (test project only)

Before testing, verify the live `diaries` columns (`id`, `user_id`, `status` and the fields in `database.types.ts`), review RLS and SQL grants, check existing `user_id` ownership as above, and then apply the migrations. To inspect current policies in the Supabase SQL Editor:

```sql
select policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'diaries'
order by policyname;
```

Use three separate contexts: **A** (the intended existing account), **B** (a separate test account provisioned only in an isolated test project), and **anon**. Never use `service_role` for these checks. Record response/error and verify the row is unchanged after every denied write.

- Published rows: readable by A, B, and anon; drafts: readable only by their owner.
- Under migration 002, A and B can each write their own rows, but neither can modify the other's rows; anon cannot write.
- If the optional fixed-UID policy is applied, B must be unable to write even B-owned rows; only A can write. Also test attempts to insert using A's `user_id` and to change ownership during update; both must fail for B.
- With public sign-ups disabled, verify an unknown email cannot create an account or obtain a session. Do not print or share tokens.

These live RLS checks require an isolated test project and are not run by `npm test`.

### Pre-push secret scan

Before pushing, scan **every commit that will be sent** (for example, `origin/develop...HEAD`), not only the local `.env` file or the latest commit. Check added source/config/example lines for Supabase secret keys and JWTs, GitHub tokens, private-key blocks, and credential-like assignments; also verify that no real `.env`, credential, or private-key file is tracked. Example files may contain variable names and obvious placeholders only.

Keep the scan output redacted: report only the file, line, and finding category—never print the matched value. If a real secret was committed, stop the push and rotate/revoke it; deleting it in a later commit does not remove it from earlier history.
