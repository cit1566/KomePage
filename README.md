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

Configure the Supabase Auth email provider and add the local/deployed site URLs to the Auth redirect allow-list. The app uses email OTP links for sign-in.

## Diary CRUD / single-author access

The app reads from `public.diaries` and expects the generated column shape in `src/libs/supabase/database.types.ts`. It stores paragraph text as a JSON string array, uses `status = 'published' | 'draft'`, and associates every write with the authenticated user's `user_id`.

The login uses Supabase email OTP. A valid login alone is **not** enough to write: the app checks for the admin-managed boolean claim `app_metadata.diary_author = true`. Grant that claim only to your own Auth user using a trusted administrator workflow (for example, a server-side `auth.admin.updateUserById()` call with a secret key). Do not use `user_metadata` for authorization, and never place a secret key in the browser or a `VITE_` variable. Sign out and back in after changing the claim so the JWT refreshes.

Before enabling writes, review and apply `supabase/migrations/20261129000100_diary_single_author.sql` in the Supabase SQL Editor. The migration enables RLS, removes broad client-role table grants, grants only the app's required SQL operations, limits reads to published rows or the current user's rows, and uses restrictive policies to constrain pre-existing permissive policies. Confirm the `diaries` table and column names match before applying it. The migration is not run automatically by the app.

The frontend check improves the UI but is not the security boundary; the database RLS policy checks the signed JWT claim and `user_id` on every write. Never place a service-role key in a `VITE_` variable or browser code. Cover images are persisted as URLs; Storage upload is not configured.

## Verification

```sh
npm test
npm run lint
npm run build
```

### Supabase RLS integration checks (test project only)

Before testing, verify the live `diaries` columns (`id`, `user_id`, `status` and the fields in `database.types.ts`), review RLS and SQL grants, then apply the migration. To inspect current policies in the Supabase SQL Editor:

```sql
select policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'diaries'
order by policyname;
```

Use three separate contexts: **A** (the designated author claim), **B** (signed in, no author claim), and **anon**. Never use `service_role` for these checks. Record the response/error and verify the row is unchanged after every denied write.

- Published rows: readable by A, B, and anon; drafts: readable only by A.
- A can create, update, and delete A-owned rows. B and anon cannot write.
- B cannot read, update, or delete A's draft; attempts to insert with A's `user_id` or change row ownership must fail.
- After granting or revoking the claim, compare the existing JWT with a session refreshed via `supabase.auth.refreshSession()`. The JWT claim used by RLS can remain stale until refresh; after refresh, the grant/revocation should take effect. Do not print or share tokens.

These live RLS checks require an isolated test project and are not run by `npm test`.

### Pre-push secret scan

Before pushing, scan **every commit that will be sent** (for example, `origin/develop...HEAD`), not only the local `.env` file or the latest commit. Check added source/config/example lines for Supabase secret keys and JWTs, GitHub tokens, private-key blocks, and credential-like assignments; also verify that no real `.env`, credential, or private-key file is tracked. Example files may contain variable names and obvious placeholders only.

Keep the scan output redacted: report only the file, line, and finding category—never print the matched value. If a real secret was committed, stop the push and rotate/revoke it; deleting it in a later commit does not remove it from earlier history.
