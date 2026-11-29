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
