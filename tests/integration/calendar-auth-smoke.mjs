// Runs the calendar migration and browser SDK against disposable GoTrue + PostgREST + PostgreSQL.
// Uses only locally created services and accounts. Opt-in source mode reads approved schedule metadata without logging it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { createCalendarApi } from '../../src/libs/api/calendarBookings.ts';
import { bookingsByDate } from '../../src/libs/calendar.ts';

const images = { postgres: 'postgres:17-alpine', auth: 'supabase/gotrue:v2.185.0', rest: 'postgrest/postgrest:v14.6' };
const testId = `kome-calendar-${randomBytes(5).toString('hex')}`;
const db = `${testId}-db`;
const auth = `${testId}-auth`;
const rest = `${testId}-rest`;
const adminPassword = randomBytes(24).toString('hex');
const authenticatorPassword = randomBytes(24).toString('hex');
const jwtSecret = randomBytes(32).toString('hex');
const password = randomBytes(18).toString('hex');
const env = (vars) => Object.entries(vars).flatMap(([key, value]) => ['-e', `${key}=${value}`]);
let phase = 'Docker preflight';
const resources = [];
let networkCreated = false;
let fixtureDirectory;
const args = process.argv.slice(2);
const realSource = args[0] === '--approved-source' && args.length === 3;
if (args.length && !realSource) {
  console.error('Usage: node tests/integration/calendar-auth-smoke.mjs [--approved-source JOBS_FILE APPROVALS_FILE]');
  process.exit(2);
}

function approvedExpected(source, approvals) {
  const catalog = JSON.parse(readFileSync(approvals, 'utf8'));
  assert.equal(catalog.length, 1);
  const [item] = catalog;
  assert.equal(Object.hasOwn(item, 'description'), false);
  const jobs = JSON.parse(readFileSync(source, 'utf8')).jobs;
  const matches = jobs.filter((job) => job.id === item.job_id);
  assert.equal(matches.length, 1);
  const [job] = matches;
  assert.equal(job.enabled, true);
  assert.equal(job.state, 'scheduled');
  const kst = new Date(Date.parse(job.next_run_at) + 9 * 60 * 60_000);
  assert.equal(kst.getUTCDay(), 6);
  const date = kst.toISOString().slice(0, 10);
  const time = kst.toISOString().slice(11, 16);
  return { id: item.id, title: item.title, date, time, repeat: 'weekly', editable: false };
}

function docker(args, input) {
  const result = spawnSync('docker', args, { input, encoding: 'utf8', timeout: 25_000 });
  if (result.status !== 0) throw new Error(`Docker operation failed: ${args[0]}`);
  return result.stdout.trim();
}
const sql = (statement) => docker(['exec', '-i', db, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres'], statement);
const port = (container, exposed) => {
  const endpoint = docker(['port', container, `${exposed}/tcp`]);
  if (!/^127\.0\.0\.1:\d+$/.test(endpoint)) throw new Error('Non-loopback Docker binding');
  return `http://${endpoint}`;
};
async function ready(check) {
  for (let tries = 0; tries < 90; tries++) {
    try { if (await check()) return; } catch { /* Service may not be ready yet. */ }
    await delay(500);
  }
  throw new Error('Service did not become ready');
}
function jwt(payload) {
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const input = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}`;
  return `${input}.${createHmac('sha256', jwtSecret).update(input).digest('base64url')}`;
}
function start(name, image, vars, publish) {
  resources.push(name);
  docker(['run', '-d', '--pull=never', '--name', name, '--network', testId,
    ...(publish ? ['-p', `127.0.0.1::${publish}`] : []), ...env(vars), image]);
}

try {
  phase = 'Approved-source expectation';
  const expectedFromSource = realSource ? approvedExpected(args[1], args[2]) : null;
  phase = 'Docker preflight';
  assert.equal(Object.hasOwn(process.env, 'DOCKER_HOST'), false);
  assert.equal(docker(['context', 'show']), 'default');
  assert.equal(docker(['context', 'inspect', 'default', '--format', '{{.Endpoints.docker.Host}}']), 'unix:///var/run/docker.sock');
  for (const image of Object.values(images)) docker(['image', 'inspect', image]);
  docker(['network', 'create', testId]);
  networkCreated = true;
  phase = 'Isolated PostgreSQL and migration';
  start(db, images.postgres, { POSTGRES_PASSWORD: adminPassword });
  await ready(() => docker(['exec', db, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']).includes('accepting connections'));
  sql(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create role authenticator login noinherit password '${authenticatorPassword}';
    grant anon, authenticated to authenticator;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
  sql(readFileSync(new URL('../../supabase/migrations/20261130000100_calendar_bookings.sql', import.meta.url), 'utf8'));
  const syncedId = expectedFromSource?.id ?? randomUUID();
  phase = realSource ? 'Approved-source export and isolated SQL import' : 'Fixture export and isolated SQL import';
  let [source, approval] = args.slice(1);
  if (!realSource) {
    fixtureDirectory = mkdtempSync(join(tmpdir(), 'kome-calendar-smoke-'));
    source = join(fixtureDirectory, 'jobs.json');
    approval = join(fixtureDirectory, 'approvals.json');
    const sourceId = randomBytes(6).toString('hex');
    writeFileSync(source, JSON.stringify({ jobs: [{ id: sourceId, enabled: true, state: 'scheduled', repeat: { times: null },
      timezone: 'UTC', schedule: { kind: 'cron', expr: '30 15 * * 4' }, next_run_at: '2026-12-31T15:30:00Z', prompt: 'NEVER_EXPORTED',
    }] }), { mode: 0o600 });
    writeFileSync(approval, JSON.stringify([{ job_id: sourceId, id: syncedId, title: 'Hermes fixture' }]), { mode: 0o600 });
  }
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../../scripts/export-calendar-hermes.mjs', import.meta.url)),
    source, approval, '--snapshot'], { encoding: 'utf8', timeout: 10_000 });
  assert.equal(result.status, 0);
  if (realSource) {
    assert.deepEqual(JSON.parse(result.stdout), [{ id: syncedId, title: expectedFromSource.title,
      starts_on: expectedFromSource.date, starts_at: expectedFromSource.time }]);
  } else assert.doesNotMatch(result.stdout, /NEVER_EXPORTED/);
  // Hex encoding keeps the JSON out of argv and avoids interpolating arbitrary SQL strings.
  const snapshotHex = Buffer.from(result.stdout, 'utf8').toString('hex');
  const applySnapshot = () => sql(`select calendar_private.replace_hermes_snapshot(convert_from(decode('${snapshotHex}', 'hex'), 'UTF8')::jsonb);`);
  const snapshotVersion = () => sql("select concat_ws(':', xmin::text, ctid::text) from public.calendar_bookings where source = 'hermes';");
  applySnapshot();
  const firstVersion = snapshotVersion();
  assert.match(firstVersion, /^\d+:\(\d+,\d+\)$/);
  applySnapshot();
  assert.equal(snapshotVersion(), firstVersion);

  phase = 'Start isolated GoTrue';
  start(auth, images.auth, {
    GOTRUE_DB_DRIVER: 'postgres', GOTRUE_DB_DATABASE_URL: `postgres://postgres:${adminPassword}@${db}:5432/postgres?search_path=auth,public`,
    GOTRUE_DB_NAMESPACE: 'auth', GOTRUE_API_HOST: '0.0.0.0', GOTRUE_API_PORT: '9999',
    GOTRUE_SITE_URL: 'http://127.0.0.1', API_EXTERNAL_URL: 'http://127.0.0.1',
    GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true', GOTRUE_MAILER_AUTOCONFIRM: 'true', GOTRUE_DISABLE_SIGNUP: 'false',
    GOTRUE_JWT_SECRET: jwtSecret, GOTRUE_JWT_EXP: '3600', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
  }, 9999);
  phase = 'Start isolated PostgREST';
  start(rest, images.rest, {
    PGRST_DB_URI: `postgres://authenticator:${authenticatorPassword}@${db}:5432/postgres`,
    PGRST_DB_ANON_ROLE: 'anon', PGRST_DB_SCHEMAS: 'public', PGRST_JWT_SECRET: jwtSecret,
  }, 3000);
  phase = 'Verify loopback bindings';
  const authUrl = port(auth, 9999);
  const restUrl = port(rest, 3000);
  phase = 'GoTrue health';
  await ready(async () => (await fetch(`${authUrl}/health`, { signal: AbortSignal.timeout(1500) })).ok);
  phase = 'PostgREST schema readiness';
  await ready(async () => (await fetch(`${restUrl}/calendar_bookings?select=id`, { signal: AbortSignal.timeout(1500) })).ok);
  const key = jwt({ role: 'anon', exp: Math.floor(Date.now() / 1000) + 3600 });
  const client = () => createClient('http://127.0.0.1:1', key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (resource, init) => {
      const request = new Request(resource, init);
      const url = new URL(request.url);
      const route = /^\/(auth|rest)\/v1(\/.*)$/.exec(url.pathname);
      if (!route) throw new Error('Unexpected fixture endpoint');
      return fetch(new Request(`${route[1] === 'auth' ? authUrl : restUrl}${route[2]}${url.search}`, request));
    } },
  });
  phase = 'Auth identities and DB ACL';
  const anon = client();
  const editor = client();
  const visitor = client();
  for (const [identity, account] of [[editor, 'editor'], [visitor, 'visitor']]) {
    const email = `${account}@example.com`;
    const created = await identity.auth.signUp({ email, password, options: { data: { calendar_editor: true } } });
    assert.equal(created.error, null);
    const { data, error } = await identity.auth.signInWithPassword({ email, password });
    assert.equal(error, null);
    assert.ok(data.session?.access_token);
  }
  const editorId = (await editor.auth.getUser()).data.user?.id;
  assert.match(editorId, /^[0-9a-f-]{36}$/);
  sql(`insert into calendar_private.editors (user_id) values ('${editorId}');`);

  phase = 'Public reads, non-editor denies, editor CRUD and exact readback';
  const pub = createCalendarApi(anon);
  const allow = createCalendarApi(editor);
  const deny = createCalendarApi(visitor);
  assert.equal(await allow.canEdit(), true);
  assert.equal(await deny.canEdit(), false);
  const expected = expectedFromSource ?? {
    id: syncedId, title: 'Hermes fixture', date: '2027-01-01', time: '00:30', repeat: 'weekly', editable: false,
  };
  const publicRows = await pub.list();
  assert.deepEqual(publicRows, [expected]);
  if (realSource) {
    phase = 'Approved-source public field projection and KST recurrence';
    const { data, error } = await anon.from('calendar_bookings').select('*');
    assert.equal(error, null);
    assert.deepEqual(data, [{ id: expected.id, title: expected.title, description: null,
      starts_on: expected.date, starts_at: `${expected.time}:00`, recurrence: 'weekly', ends_on: null, source: 'hermes' }]);
    const day = (offset) => new Date(Date.parse(expected.date) + offset * 86_400_000).toISOString().slice(0, 10);
    const occurrences = bookingsByDate(publicRows, [-7, 0, 1, 7, 14].map(day));
    assert.deepEqual([...occurrences.keys()], [day(0), day(7), day(14)]);
    for (const entries of occurrences.values()) assert.deepEqual(entries, [expected]);
  }
  phase = 'Anonymous and authenticated write policy';
  const id = randomUUID();
  const draft = { title: 'Smoke fixture', date: '2027-01-01', time: '08:30', repeat: 'weekly', until: '2027-01-15' };
  await allow.create(draft, id);
  await allow.create(draft, id);
  for (const actor of [pub, deny]) {
    await assert.rejects(actor.create(draft, randomUUID()));
    await assert.rejects(actor.update(id, { ...draft, title: 'Denied' }));
    await assert.rejects(actor.remove(id));
    assert.equal((await pub.list()).find((entry) => entry.id === id)?.title, draft.title);
  }
  assert.equal((await editor.from('calendar_bookings').update({ title: 'Denied' }).eq('id', syncedId).select('id')).data?.length, 0);
  assert.equal((await editor.from('calendar_bookings').delete().eq('id', syncedId).select('id')).data?.length, 0);
  assert.ok((await editor.from('calendar_bookings').insert({ ...draft, source: 'hermes' })).error);
  assert.ok((await visitor.from('calendar_bookings').select('user_id')).error);
  await allow.update(id, { ...draft, title: 'Updated', time: undefined, repeat: 'none' });
  assert.deepEqual((await pub.list()).find((entry) => entry.id === id), {
    id, title: 'Updated', date: draft.date, repeat: 'none', editable: true,
  });
  await allow.remove(id);
  assert.deepEqual((await pub.list()).map((row) => row.id), [syncedId]);

  phase = 'Invalid credentials and ACL revocation';
  const expired = jwt({ role: 'authenticated', sub: editorId, exp: 1 });
  assert.equal((await fetch(`${restUrl}/calendar_bookings`, { headers: { authorization: `Bearer ${expired}` } })).status, 401);
  sql(`delete from calendar_private.editors where user_id = '${editorId}';`);
  assert.equal(await allow.canEdit(), false);
  await assert.rejects(allow.create(draft, randomUUID()));
  console.log('Isolated GoTrue + PostgREST + PostgreSQL: role matrix, CRUD/readback, synced protection and revocation OK.');
  console.log(realSource
    ? 'Approved real source: one exact anonymous row, no description or source internals, Saturday KST recurrence, identical reapply without row update.'
    : 'Synthetic source fixture: exact KST month/year rollover and identical reapply without row update.');
} catch (error) {
  // Don't dump requests, response objects, JWTs, credential-bearing Docker args or service logs.
  console.error(`Calendar smoke failed during ${phase}: ${error.name}${error.code ? ` (${error.code})` : ''}`);
  for (const [service, container] of [['Auth', auth], ['REST', rest]].filter(([, name]) => resources.includes(name))) {
    const status = spawnSync('docker', ['inspect', '--format', '{{.State.Status}}', container], { encoding: 'utf8', timeout: 5000 });
    if (status.status === 0) {
      console.error(`${service} container: ${status.stdout.trim()}`);
      if (status.stdout.trim() === 'exited') {
        const logs = spawnSync('docker', ['logs', '--tail', '10', container], { encoding: 'utf8', timeout: 5000 });
        const match = /(?:SQLSTATE|SQL state)[ :]+([A-Z0-9]{5})/i.exec(logs.stdout + logs.stderr);
        if (match) console.error(`${service} startup SQLSTATE: ${match[1]}`);
        const missing = /(?:role|type|relation|schema|extension) \\?"([a-z0-9_.-]+)\\?" does not exist/i.exec(logs.stdout + logs.stderr);
        if (missing) console.error(`${service} missing startup object: ${missing[1]}`);
        for (const expected of ['config', 'migration', 'uuid-ossp', 'pgcrypto', 'supabase_auth_admin', 'supabase_admin', 'permission denied', 'does not exist', 'connection refused', 'required']) {
          if ((logs.stdout + logs.stderr).toLowerCase().includes(expected)) console.error(`${service} startup hint: ${expected}`);
        }
      }
    }
  }
  process.exitCode = 1;
} finally {
  if (fixtureDirectory) rmSync(fixtureDirectory, { recursive: true, force: true });
  for (const name of resources.reverse()) spawnSync('docker', ['rm', '-fv', name], { stdio: 'ignore', timeout: 10_000 });
  if (networkCreated) spawnSync('docker', ['network', 'rm', testId], { stdio: 'ignore', timeout: 10_000 });
}
