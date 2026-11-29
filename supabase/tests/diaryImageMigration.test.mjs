// Standalone: PGLITE_MODULE=/absolute/path/to/@electric-sql/pglite/dist/index.js node --test supabase/tests/diaryImageMigration.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import test from "node:test";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");
const readMigration = name => readFile(new URL(`../migrations/${name}.sql`, import.meta.url), "utf8");
const diaryPolicies = await readMigration("20261129000200_diary_existing_account_writes");
const migration = await readMigration("20261129000300_diary_image_storage");
const a = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const b = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const id = "11111111-1111-1111-1111-111111111111";
const otherId = "22222222-2222-2222-2222-222222222222";
const file = "cccccccc-cccc-cccc-cccc-cccccccccccc.webp";
const alternateFile = "dddddddd-dddd-dddd-dddd-dddddddddddd.avif";
const pathA = `${a}/${file}`;
const image = `storage://diary-images/${pathA}`;

async function database(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to public;
    create schema storage;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
    create function storage.extension(name text) returns text language sql immutable as $$ select regexp_replace(name, '^.*[.]', '') $$;
    create table storage.buckets(id text primary key, name text not null unique, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text references storage.buckets(id), name text, owner_id text, primary key(bucket_id, name));
    create table public.diaries(id uuid primary key, user_id uuid not null, status text not null, img text);
    grant usage on schema storage to public;
    grant select,insert,update,delete on all tables in schema storage to anon, authenticated, service_role;
    grant select on public.diaries to service_role;
    alter table storage.buckets enable row level security;
    alter table storage.objects enable row level security;
    create policy legacy_objects on storage.objects to public using (true) with check (true);
    create policy legacy_buckets on storage.buckets to public using (true) with check (true);
    insert into storage.buckets values ('unrelated', 'unrelated', true, null, null);
    insert into public.diaries values ('${otherId}', '${a}', 'published', 'https://example.org/legacy.png');
  `);
  await db.exec(diaryPolicies);
  return db;
}

async function as(db, role, uid, body) {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? ""]);
  await db.exec(`set role ${role}`);
  try { return await body(); }
  finally { await db.exec("reset role"); }
}

async function put(db, path, owner, bucket = "diary-images") {
  return db.query("insert into storage.objects (bucket_id, name, owner_id) values ($1,$2,$3)", [bucket, path, owner]);
}

async function attach(db, diaryId, owner, image) {
  return db.query("insert into public.diaries values ($1,$2,'draft',$3)", [diaryId, owner, image]);
}

const code = code => error => error.code === code;

test("refuses to repurpose an existing public or misconfigured bucket", async t => {
  const db = await database(t);
  for (const [isPublic, fileLimit] of [[true, 5242880], [false, 5242881]]) {
    await db.query("insert into storage.buckets values ('diary-images','diary-images',$1,$2,array['image/jpeg','image/png','image/webp','image/avif'])", [isPublic, fileLimit]);
    await assert.rejects(db.exec(migration), /incompatible settings/);
    assert.deepEqual((await db.query("select public, file_size_limit::int from storage.buckets where id='diary-images'")).rows, [{ public: isPublic, file_size_limit: fileLimit }]);
    await db.exec("delete from storage.buckets where id='diary-images'");
  }
});

test("restricts Storage even when broad permissive policies already exist", async t => {
  const db = await database(t);
  await db.exec(migration);
  assert.deepEqual((await db.query("select public from storage.buckets where id='diary-images'")).rows, [{ public: false }]);
  await as(db, "authenticated", a, async () => {
    await put(db, pathA, a);
    for (const path of [`${b}/${file}`, `${a}/nested/${file}`, `${a}/bad.webp`, `${a}/${file}.gif`, `${pathA}\n`]) {
      await assert.rejects(put(db, path, a), code("42501"));
    }
    await assert.rejects(put(db, `${a}/${alternateFile}`, b), code("42501"));
    assert.deepEqual((await db.query("select name from storage.objects where bucket_id='diary-images'")).rows, [{ name: pathA }]);
    assert.equal((await db.query("update storage.objects set name=$1 where bucket_id='diary-images'", [`${a}/${alternateFile}`])).affectedRows, 0);
    await put(db, "allowed/path.txt", a, "unrelated");
    await assert.rejects(db.query("update storage.objects set bucket_id='diary-images', name=$1 where bucket_id='unrelated'", [`${a}/${alternateFile}`]), code("42501"));
    assert.equal((await db.query("update storage.buckets set public=true where id='diary-images'")).affectedRows, 0);
    assert.equal((await db.query("delete from storage.buckets where id='diary-images'")).affectedRows, 0);
    assert.equal((await db.query("update storage.buckets set public=false where id='unrelated'")).affectedRows, 1);
  });
  for (const [role, uid] of [["anon", null], ["authenticated", b]]) {
    await as(db, role, uid, async () => {
      assert.deepEqual((await db.query("select name from storage.objects where bucket_id='diary-images'")).rows, []);
      assert.equal((await db.query("delete from storage.objects where bucket_id='diary-images'")).affectedRows, 0);
      assert.equal((await db.query("select name from storage.objects where bucket_id='unrelated'")).rows.length, 1);
      if (role === "anon") await assert.rejects(put(db, `${b}/${file}`, b), code("42501"));
    });
  }
  await as(db, "authenticated", a, async () => {
    assert.equal((await db.query("delete from storage.objects where bucket_id='diary-images'")).affectedRows, 1);
  });
});

test("guards managed diary references while leaving legacy images untouched", async t => {
  const db = await database(t);
  await db.exec(migration);
  await put(db, `${a}/${alternateFile}`, b);
  await as(db, "authenticated", a, async () => {
    await assert.rejects(attach(db, id, a, image), code("23514"));
    await assert.rejects(attach(db, id, a, `storage://diary-images/${a}/${alternateFile}`), code("23514"));
    await put(db, pathA, a);
    for (const malformed of [image.replace(a, b), `${image}\n`, `${image}?x=y`, image.replace("storage", "STORAGE"), image.replace("diary-images", "another-bucket")]) {
      await assert.rejects(attach(db, id, a, malformed), code("23514"));
    }
    await attach(db, id, a, image);
    await assert.rejects(db.query("update public.diaries set img=$1 where id=$2", [image, otherId]), code("23505"));
    assert.deepEqual((await db.query("select img from public.diaries where id=$1", [otherId])).rows, [{ img: "https://example.org/legacy.png" }]);
  });
});

test("signer RPC is service-only and returns no legacy, missing, or misowned objects", async t => {
  const db = await database(t);
  await db.exec(migration);
  await put(db, pathA, a);
  await attach(db, id, a, image);
  const find = (diaryId, viewer = null) => db.query("select * from public.kome_diary_image_for_signing($1, $2)", [diaryId, viewer]);
  for (const [role, uid] of [["anon", null], ["authenticated", a]]) {
    await as(db, role, uid, () => assert.rejects(find(id, a), code("42501")));
  }
  await as(db, "service_role", null, async () => {
    assert.deepEqual((await find(otherId)).rows, []);
    assert.deepEqual((await find(id)).rows, []);
    assert.deepEqual((await find(id, b)).rows, []);
    assert.deepEqual((await find(id, a)).rows, [{ status: "draft", user_id: a, img: image }]);
  });
  await db.query("update public.diaries set status='published' where id=$1", [id]);
  await as(db, "service_role", null, async () => {
    assert.deepEqual((await find(id)).rows, [{ status: "published", user_id: a, img: image }]);
  });
  await db.query("update storage.objects set owner_id=$1 where name=$2", [b, pathA]);
  await as(db, "service_role", null, async () => assert.deepEqual((await find(id)).rows, []));
  await db.query("delete from storage.objects where name=$1", [pathA]);
  await as(db, "service_role", null, async () => assert.deepEqual((await find(id)).rows, []));
});
