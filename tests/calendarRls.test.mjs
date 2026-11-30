import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const editor = '11111111-1111-4111-8111-111111111111';
const visitor = '22222222-2222-4222-8222-222222222222';
const event = '33333333-3333-4333-8333-333333333333';
const migration = new URL('../supabase/migrations/20261130000100_calendar_bookings.sql', import.meta.url);

async function setup(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$; grant usage on schema auth to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
  const sql = await readFile(migration, 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  await db.exec(sql);
  return db;
}

async function as(db, role, uid = '') {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid]);
  // A forged/user-editable metadata claim must not confer calendar access.
  await db.query("select set_config('request.jwt.claims', $1, false)", ['{"user_metadata":{"calendar_editor":true}}']);
  await db.exec(`set role ${role}`);
}

const insert = "insert into public.calendar_bookings (id, title, starts_on, recurrence) values ($1, 'Public event', '2026-12-01', 'none')";
const rows = (db) => db.query('select id, title, source from public.calendar_bookings order by id').then((r) => r.rows);
const denied = { code: '42501' };

test('public calendar metadata is readable but only ACL members can mutate manual events', async (t) => {
  const db = await setup(t);
  const schema = await db.query("select to_regclass('public.calendar_bookings') is not null as present");
  assert.equal(schema.rows[0].present, true, 'calendar table migration missing');
  await db.query('insert into calendar_private.editors (user_id) values ($1)', [editor]);
  await as(db, 'authenticated', editor);
  assert.deepEqual((await db.query('select public.calendar_can_edit() as allowed')).rows, [{ allowed: true }]);
  await db.query(insert, [event]);
  await as(db, 'anon');
  assert.deepEqual(await rows(db), [{ id: event, title: 'Public event', source: 'manual' }]);
  await assert.rejects(db.query(insert, [visitor]), denied);
  await assert.rejects(db.exec("update public.calendar_bookings set title = 'Denied'"), denied);
  await assert.rejects(db.exec('delete from public.calendar_bookings'), denied);
  await as(db, 'authenticated', visitor);
  assert.deepEqual((await db.query('select public.calendar_can_edit() as allowed')).rows, [{ allowed: false }]);
  await assert.rejects(db.query(insert, [visitor]), denied);
  assert.equal((await db.query("update public.calendar_bookings set title = 'Denied'")).affectedRows, 0);
  assert.equal((await db.query('delete from public.calendar_bookings')).affectedRows, 0);
  await assert.rejects(db.exec('select * from calendar_private.editors'), denied);
  assert.equal((await rows(db))[0].title, 'Public event');
  await as(db, 'authenticated', editor);
  assert.equal((await db.query("update public.calendar_bookings set title = 'Edited' where id = $1", [event])).affectedRows, 1);
  assert.equal((await rows(db))[0].title, 'Edited');
  assert.equal((await db.query('delete from public.calendar_bookings where id = $1', [event])).affectedRows, 1);
  assert.deepEqual(await rows(db), []);
});

const snapshot = [
  { id: visitor, title: 'Approved fixture', starts_on: '2027-01-01', starts_at: '08:30' },
];
const sync = (db, input = snapshot) => db.query(
  'select calendar_private.replace_hermes_snapshot($1::jsonb)', [JSON.stringify(input)],
);

test('a trusted snapshot is idempotent, replaces only synced rows, and is read-only to web roles', async (t) => {
  const db = await setup(t);
  const exists = await db.query("select to_regprocedure('calendar_private.replace_hermes_snapshot(jsonb)') is not null as present");
  assert.equal(exists.rows[0].present, true, 'snapshot function missing');
  await db.query('insert into calendar_private.editors (user_id) values ($1)', [editor]);
  await db.query(insert, [event]);
  await sync(db);
  await sync(db);
  await assert.rejects(sync(db, [{ ...snapshot[0], prompt: 'Private fixture' }]), { code: '22023' });
  await assert.rejects(sync(db, [{ ...snapshot[0], id: event }]), { code: '23505' });
  await as(db, 'anon');
  assert.deepEqual(await rows(db), [
    { id: visitor, title: 'Approved fixture', source: 'hermes' },
    { id: event, title: 'Public event', source: 'manual' },
  ]);
  await as(db, 'authenticated', editor);
  await assert.rejects(sync(db, []), denied);
  assert.equal((await db.query("update public.calendar_bookings set title = 'Denied' where id = $1", [visitor])).affectedRows, 0);
  assert.equal((await db.query('delete from public.calendar_bookings where id = $1', [visitor])).affectedRows, 0);
  await assert.rejects(db.query("insert into public.calendar_bookings (title, starts_on, recurrence, source) values ('X', '2027-01-01', 'weekly', 'hermes')"), denied);
  await as(db, 'service_role');
  await assert.rejects(sync(db, []), denied);
  await db.exec('reset role');
  await sync(db, []);
  assert.deepEqual(await rows(db), [{ id: event, title: 'Public event', source: 'manual' }]);
});
