// Deliberately creates only local, disposable services and random synthetic users.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { createInterestIssuesApi } from '../../src/libs/api/interestIssues.ts';

const images = { db: 'postgres:17-alpine', auth: 'supabase/gotrue:v2.185.0', rest: 'postgrest/postgrest:v14.6' };
const name = `kome-issues-${randomBytes(5).toString('hex')}`;
const db = `${name}-db`;
const auth = `${name}-auth`;
const rest = `${name}-rest`;
const secret = () => randomBytes(32).toString('hex');
const dbPassword = secret(), restPassword = secret(), signingKey = secret();
const resources = [];
let networkCreated = false;
let gateway;
let phase = 'preflight';

function docker(args, input) {
  const result = spawnSync('docker', args, { input, encoding: 'utf8', timeout: 25_000 });
  if (result.status !== 0) throw new Error(`Docker ${args[0]} failed`);
  return result.stdout.trim();
}
function start(container, image, vars, exposed) {
  const env = Object.entries(vars).flatMap(([key, value]) => ['-e', `${key}=${value}`]);
  docker(['run', '-d', '--pull=never', '--name', container, '--network', name,
    ...(exposed ? ['-p', `127.0.0.1::${exposed}`] : []), ...env, image]);
  resources.push(container);
}
const sql = (statement) => docker(['exec', '-i', db, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres'], statement);
const endpoint = (container, port) => {
  const address = docker(['port', container, `${port}/tcp`]);
  assert.match(address, /^127\.0\.0\.1:\d+$/);
  return `http://${address}`;
};
async function ready(check) {
  for (let tries = 0; tries < 80; tries++) {
    try { if (await check()) return; } catch { /* wait for startup */ }
    await delay(500);
  }
  throw new Error('Local service readiness expired');
}
const health = async (url) => (await fetch(url, { signal: AbortSignal.timeout(1500) })).ok;
function anonKey() {
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role: 'anon', exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  return `${body}.${createHmac('sha256', signingKey).update(body).digest('base64url')}`;
}

// Browser-compatible loopback gateway; intentionally not a production gateway.
async function startGateway(authUrl, restUrl) {
  gateway = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] ?? '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range');
    if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
    const match = /^\/(auth|rest)\/v1(\/[^/].*)$/.exec(req.url ?? '');
    if (!match) { res.writeHead(404).end(); return; }
    try {
      const body = [];
      for await (const data of req) body.push(data);
      const headers = new Headers();
      for (const key of ['authorization', 'apikey', 'accept', 'content-type', 'prefer', 'range', 'range-unit', 'x-supabase-api-version']) {
        if (typeof req.headers[key] === 'string') headers.set(key, req.headers[key]);
      }
      const dest = (match[1] === 'auth' ? authUrl : restUrl) + match[2];
      const upstream = await fetch(dest, { method: req.method, headers, redirect: 'manual',
        body: body.length ? Buffer.concat(body) : undefined, signal: AbortSignal.timeout(10_000) });
      for (const key of ['content-type', 'content-range', 'preference-applied']) {
        if (upstream.headers.has(key)) res.setHeader(key, upstream.headers.get(key));
      }
      res.writeHead(upstream.status).end(Buffer.from(await upstream.arrayBuffer()));
    } catch { res.writeHead(502).end(); }
  });
  await new Promise((resolve, reject) => gateway.once('error', reject).listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${gateway.address().port}`;
}

try {
  const args = process.argv.slice(2);
  assert.ok(args.length === 0 || (args.length === 1 && args[0] === '--browser'));
  assert.ok(!process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT, 'Unset Docker endpoint overrides');
  assert.equal(docker(['context', 'show']), 'default');
  assert.equal(docker(['context', 'inspect', 'default', '--format', '{{.Endpoints.docker.Host}}']), 'unix:///var/run/docker.sock');
  for (const image of Object.values(images)) docker(['image', 'inspect', image]);
  docker(['network', 'create', name]);
  networkCreated = true;

  phase = 'PostgreSQL bootstrap';
  start(db, images.db, { POSTGRES_PASSWORD: dbPassword });
  await ready(() => docker(['exec', db, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']).includes('accepting connections'));
  sql(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create role authenticator login noinherit password '${restPassword}';
    grant anon, authenticated to authenticator;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
  phase = 'GoTrue migrations and readiness';
  start(auth, images.auth, {
    GOTRUE_DB_DRIVER: 'postgres', GOTRUE_DB_DATABASE_URL: `postgres://postgres:${dbPassword}@${db}:5432/postgres?search_path=auth,public`,
    GOTRUE_DB_NAMESPACE: 'auth', GOTRUE_API_HOST: '0.0.0.0', GOTRUE_API_PORT: '9999',
    GOTRUE_SITE_URL: 'http://127.0.0.1', API_EXTERNAL_URL: 'http://127.0.0.1',
    GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true', GOTRUE_MAILER_AUTOCONFIRM: 'true', GOTRUE_DISABLE_SIGNUP: 'false',
    GOTRUE_JWT_SECRET: signingKey, GOTRUE_JWT_EXP: '3600', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
  }, 9999);
  const authUrl = endpoint(auth, 9999);
  await ready(() => health(`${authUrl}/health`));

  phase = 'Load SQL fixture and start PostgREST';
  sql(readFileSync(new URL('./interest-issues.fixture.sql', import.meta.url), 'utf8'));
  start(rest, images.rest, { PGRST_DB_URI: `postgres://authenticator:${restPassword}@${db}:5432/postgres`,
    PGRST_DB_ANON_ROLE: 'anon', PGRST_DB_SCHEMAS: 'public', PGRST_JWT_SECRET: signingKey, PGRST_DB_MAX_ROWS: '2' }, 3000);
  const restUrl = endpoint(rest, 3000);
  // Root health (anonymous access to the table itself must be denied).
  await ready(() => health(`${restUrl}/`));
  const supabaseUrl = await startGateway(authUrl, restUrl);
  const key = anonKey();
  const client = () => createClient(supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const anon = client();
  const a = client(), b = client();
  const accountA = { email: 'issue-a@example.com', password: secret() };
  const accountB = { email: 'issue-b@example.com', password: secret() };
  const signIn = async (sdk, account) => {
    const { data, error } = await sdk.auth.signInWithPassword(account);
    assert.equal(error, null);
    assert.ok(data.session?.access_token);
    assert.equal((await sdk.auth.getUser()).data.user?.id, data.user.id);
    return data.session;
  };
  const apiFor = (sdk, session) => createInterestIssuesApi(sdk, { id: session.user.id, token: session.access_token });
  const table = (sdk) => sdk.from('interest_issues');
  phase = 'Two synthetic Auth accounts';
  for (const account of [accountA, accountB]) assert.equal((await client().auth.signUp(account)).error, null);
  const sessionA = await signIn(a, accountA);
  const sessionB = await signIn(b, accountB);
  const apiA = apiFor(a, sessionA), apiB = apiFor(b, sessionB);
  const draft = { title: 'A private fixture', url: 'https://example.com/article', note: 'API sample', category: '기술' };
  const bDraft = { ...draft, title: 'B private fixture' };
  phase = 'Owner create/read and DB defaults';
  assert.deepEqual(await apiA.list(), []);
  await apiA.create(draft);
  await apiB.create(bDraft);
  const [entry] = await apiA.list();
  const [entryB] = await apiB.list();
  assert.ok(Number.isFinite(Date.parse(entry.created_at)));
  assert.ok(Number.isFinite(Date.parse(entryB.created_at)));
  assert.deepEqual(entry, { id: entry.id, created_at: entry.created_at, ...draft });
  assert.deepEqual(entryB, { id: entryB.id, created_at: entryB.created_at, ...bDraft });
  const getStored = async () => {
    const { data, error } = await table(a).select('id,title,user_id,created_at,updated_at').eq('id', entry.id).single();
    assert.equal(error, null);
    return data;
  };
  const original = await getStored();
  assert.equal(original.user_id, sessionA.user.id);
  assert.ok(Date.parse(original.created_at));
  assert.equal(original.created_at, original.updated_at);

  phase = 'Anonymous grants and cross-account RLS (direct PostgREST)';
  const denied = [table(anon).select('id'), table(anon).insert(draft),
    table(anon).update({ title: 'Denied' }).eq('id', entry.id), table(anon).delete().eq('id', entry.id),
    table(b).insert({ title: 'Denied', user_id: sessionA.user.id }),
    table(b).update({ user_id: sessionA.user.id }).eq('id', entryB.id),
    table(a).insert({ title: 'Denied', created_at: original.created_at }),
    table(a).update({ updated_at: original.updated_at }).eq('id', entry.id)];
  for (const request of denied) assert.equal((await request).error?.code, '42501');
  for (const [sdk, owned] of [[a, entry], [b, entryB]]) {
    const result = await table(sdk).select('id'); // No client-side owner filter.
    assert.equal(result.error, null);
    assert.deepEqual(result.data, [{ id: owned.id }]);
  }
  for (const request of [table(b).select('id').eq('id', entry.id),
    table(b).update({ title: 'Denied' }).eq('id', entry.id).select('id'),
    table(b).delete().eq('id', entry.id).select('id')]) {
    const result = await request;
    assert.equal(result.error, null);
    assert.deepEqual(result.data, []);
  }
  assert.deepEqual(await getStored(), original);
  assert.deepEqual(await apiB.list(), [entryB]);

  phase = 'Owner update, fresh Auth session, delete and pagination';
  const edit = { ...draft, title: 'A updated fixture', category: '산업' };
  await apiA.update(entry.id, edit);
  const stored = await getStored();
  assert.equal(stored.created_at, original.created_at);
  assert.equal(stored.user_id, original.user_id);
  assert.ok(Date.parse(stored.updated_at) > Date.parse(original.updated_at));
  const fresh = client();
  const freshSession = await signIn(fresh, accountA);
  assert.notEqual(freshSession.refresh_token, sessionA.refresh_token);
  const freshApi = apiFor(fresh, freshSession);
  assert.deepEqual(await freshApi.list(), [{ id: entry.id, created_at: entry.created_at, ...edit }]);
  await apiA.create({ ...draft, title: 'Another fixture' });
  await apiA.create({ ...draft, title: 'Latest fixture' });
  const paged = await freshApi.list();
  assert.deepEqual(paged.map(({ title }) => title), ['Latest fixture', 'Another fixture', edit.title]);
  for (const item of paged) await freshApi.remove(item.id);
  assert.deepEqual(await apiA.list(), []);
  assert.deepEqual(await apiB.list(), [entryB]);
  console.log('GoTrue + PostgREST + PostgreSQL: owner CRUD, fresh login, timestamps, API row cap, anonymous grants and cross-account RLS passed.');

  if (args[0] === '--browser') {
    phase = 'Chromium /issues';
    const { browserSmoke } = await import('./interest-issues-browser.mjs');
    await browserSmoke({ supabaseUrl, key, client, signIn, accountA, accountB, entryB,
      step: (label) => { phase = `Chromium /issues: ${label}`; } });
    console.log('Chromium /issues: cross-tab isolation, legacy preservation, CRUD/readback, fresh browser session, search/filter, errors, loading and mobile layout passed.');
  }
} catch (error) {
  // Never dump DB/GOTRUE logs, request bodies, tokens, or generated accounts/passwords.
  console.error(`Interest issues smoke failed at ${phase}: ${error.name}${error.code ? ` (${error.code})` : ''}`);
  process.exitCode = 1;
} finally {
  if (gateway) await new Promise((resolve) => gateway.close(resolve));
  function cleanup(args) {
    try { docker(args); } catch { process.exitCode = 1; console.error(`Failed to clean up disposable ${args[0]} target: ${args.at(-1)}`); }
  }
  for (const container of resources.reverse()) cleanup(['rm', '-fv', container]);
  if (networkCreated) cleanup(['network', 'rm', name]);
}
