# KomeDaGe

React + TypeScript + Vite diary site backed by Supabase.

## Local setup

```sh
npm ci
cp .env.example .env.local
# Set the Supabase project URL and publishable/anon key in .env.local
npm run dev
```

Required browser-safe environment variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY` (Supabase publishable/anon key only; never put a service-role key in a Vite variable)

Configure the Supabase Auth email provider and add the local/deployed site URLs to the Auth redirect allow-list. The app uses email OTP links for sign-in.

## Diary CRUD / access requirements

The app reads from `public.diaries` and expects the generated column shape in `src/libs/supabase/database.types.ts`. It stores paragraph text as a JSON string array, uses `status = 'published' | 'draft'`, and associates every write with the authenticated user's `user_id`.

Before enabling writes, verify Row Level Security is enabled and that policies allow:

- anonymous/authenticated reads only for published entries;
- authenticated users to read their own entries (including drafts);
- inserts only when `user_id = auth.uid()`;
- updates/deletes only when the row belongs to `auth.uid()` (and updates retain that ownership).

Do not use a service-role key in the client. Apply policies through a reviewed migration in the Supabase project; this repo does not apply database changes automatically. If the project's current table or policies differ, reconcile them before deployment.

Cover images are persisted as URLs. File upload is intentionally not wired because the project does not document or configure a Supabase Storage bucket/policy.

## Verification

```sh
npm test
npm run lint
npm run build
```
