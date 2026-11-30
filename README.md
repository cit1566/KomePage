# KomeDaGe

React + TypeScript + Vite diary site backed by Supabase.

## Site tabs

- **Calendar** (`/calendar`): browse months, jump to today, and select a day to see the diary entries available to the current session. It is a diary archive, not a Google Calendar integration or an event editor.
- **Interest issues** (`/issues`): save a title, category, optional source URL, and note; search, edit, or delete entries. Data lives in local storage for the current browser profile and site origin, not in Supabase. It is not published or synced between devices; clearing site data removes it. Use HTTPS or localhost.

For static hosting, serve `dist/` over HTTPS and rewrite page URLs (including `/calendar`, `/issues`, and `/diary/:id`) to `index.html`; keep requests for built assets mapped to their actual files.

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

## Diary image Storage

New attachments go to the **private** `diary-images` bucket (5 MiB maximum; JPEG, PNG, WebP or AVIF). Click the cover to open the native file picker; **이미지 옵션** opens the external URL and alt-text fields. The editor previews the selected file locally and uploads only when saving. In a build without uploads enabled, file selection and preview still work, but the editor asks you to cancel the selection before saving the diary. `diaries.img` stores `storage://diary-images/<user-uid>/<object-uuid>.<ext>`, not the signed URL. Existing HTTP(S) images still use their original URLs and are **not** protected by this bucket's policy.

The `diary-image` Edge Function accepts only the diary ID. It signs the validated object referenced by that row for anonymous readers of published diaries or for the Auth-verified draft owner. The signing credential stays server-side. Unpublishing blocks new anonymous links; the issued token lasts 60 seconds, but cached responses or copies can outlive the token. Uploads use `cacheControl: "0"` for browser caching; do not assume that clears the CDN cache or guarantees immediate revocation. See the Supabase Smart CDN documentation (`guides/storage/cdn/smart-cdn`).

**Rollout:** First inspect existing bucket settings, project upload limits, SQL grants and RLS in the test project. Apply `20261129000300_diary_image_storage.sql` after 002 and deploy the `diary-image` Edge Function using the checked-in function configuration. Deploy the reader with uploads disabled and verify it in the test project. Only then enable uploads by building the frontend with `VITE_DIARY_IMAGE_UPLOADS=true`. Cached older clients may not display managed paths. For rollback, disable uploads first and keep the private bucket, signing checks, and reader support available for existing records. Never make the bucket public as a rollback.

**Test-project acceptance checks:** (1) author uploads and views a draft cover; anonymous visitors and another account cannot obtain a signed link or download it directly, (2) publishing enables a new anonymous link, (3) unpublishing prevents new anonymous links and the previously signed URL is separately checked on the origin and CDN, (4) replacing or deleting a cover leaves the correct object accessible and the old object no longer referenced, (5) existing web URLs still display. Replacing or deleting an already-persisted cover attempts to remove its old owned object; cleanup failures or failed diary writes after an upload can leave private orphan files. `npm test` does not exercise the deployed Storage/Auth/CDN stack.

**Local end-to-end test:** With Docker running, run `bash tests/integration/diary-storage-stack.sh`. To also verify the browser file chooser and cover rendering after opening the saved diary in a fresh browser context, set `DIARY_PLAYWRIGHT_MODULE` to your Playwright `index.mjs` (with Chromium installed) and pass `--browser`. The script uses a disposable Supabase stack and synthetic accounts. The signing response contains a root-relative Storage path; the browser resolves it against `VITE_SUPABASE_URL`. Deploy the compatible frontend and Edge Function together before enabling attachments.

## Verification

```sh
npm test
npm run lint
npm run build
```

### Local SQL migration tests (PGlite)

Run from the repository root. Verified on Linux with Node.js `v26.12.1` and `@electric-sql/pglite@0.6.1`. This test runs separately from `npm test`, and the command installs its dependency outside the repository without changing the application lockfile.

```sh
pglite_dir=$(mktemp -d "${TMPDIR:-$HOME}/kome-pglite.XXXXXX")
npm install --prefix "$pglite_dir" --no-save --no-package-lock @electric-sql/pglite@0.6.1
PGLITE_MODULE="$pglite_dir/node_modules/@electric-sql/pglite/dist/index.js" \
  node --test supabase/tests/diaryImageMigration.test.mjs
```

Verification status: **local SQL — 4/4 passed and independently reproduced** using the command above. The tests run against an isolated PostgreSQL fixture with Supabase-like schemas and roles. **Hosted integration — pending:** this result does not cover Supabase Auth, the Storage API, or CDN behavior.

### Supabase RLS integration checks (test project only)

Before testing, verify the live `diaries` columns (`id`, `user_id`, `status` and the fields in `database.types.ts`), review RLS and SQL grants, check existing `user_id` ownership as above, and then apply the migrations. To inspect current policies in the Supabase SQL Editor:

```sql
select policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'diaries'
order by policyname;
```

Use three separate contexts: **A** (the intended existing account), **B** (a separate test account provisioned only in an isolated test project), and **anon**. Never use `service_role` for these checks. Record response/error and verify the row is unchanged after every denied write.

- **Row visibility:** published rows are readable by A, B, and anon; drafts are readable only by their owner. Anon cannot write.
- [ ] **Single-author restriction:** verify the hosted project has an effective fixed-UID write policy for A. A must be able to create, update, and delete A-owned diaries. B must be able to sign in but must be denied diary writes, including creating or editing B-owned rows, deleting a B-owned test row, inserting with A's `user_id`, and changing ownership. Without the fixed-UID policy, migration 002 permits both users to write their own rows; that is not a pass for this check.
- [ ] **Public sign-up disabled:** check the Auth setting separately from RLS. With a fresh email address, verify that the enabled public sign-up paths do not create a new Auth user or issue a session. Confirm A can still sign in. Do not print or share tokens.

These live RLS checks require an isolated test project and are not run by `npm test`.

### Pre-push secret scan

Before pushing, scan **every commit that will be sent** (for example, `origin/develop...HEAD`), not only the local `.env` file or the latest commit. Check added source/config/example lines for Supabase secret keys and JWTs, GitHub tokens, private-key blocks, and credential-like assignments; also verify that no real `.env`, credential, or private-key file is tracked. Example files may contain variable names and obvious placeholders only.

Keep the scan output redacted: report only the file, line, and finding category—never print the matched value. If a real secret was committed, stop the push and rotate/revoke it; deleting it in a later commit does not remove it from earlier history.
