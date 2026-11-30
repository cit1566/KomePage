import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { createDiaryImageStorageClient } from '../../src/libs/storage/diaryImageClient.ts';

const [statusPath, apiPort, ...args] = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 1 && args[0] === '--browser'));
const status = JSON.parse(readFileSync(statusPath, 'utf8'));
const url = `http://127.0.0.1:${apiPort}`;
assert.equal(new URL(status.API_URL).origin, url);
const key = status.ANON_KEY ?? status.PUBLISHABLE_KEY;
const adminKey = status.SERVICE_ROLE_KEY ?? status.SECRET_KEY;
assert.ok(key && adminKey && key !== adminKey, 'Missing local CLI keys');
const password = randomBytes(24).toString('hex');
const bucket = 'diary-images';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNYbZ4BAALbAUukKP4mAAAAAElFTkSuQmCC', 'base64');
const file = () => new File([png], 'diary-smoke.png', { type: 'image/png' });
function client(apiKey = key) {
  return createClient(url, apiKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
function ok(result, operation) {
  if (result.error) throw new Error(`${operation}: ${result.error.name ?? 'API error'} ${result.error.code ?? result.error.status ?? ''}: ${result.error.message}`);
  return result.data;
}
const anon = client();
const admin = client(adminKey);
async function signIn(email, sessionClient = client()) {
  const { session, user } = ok(await sessionClient.auth.signInWithPassword({ email, password }), 'Password sign-in');
  assert.equal(ok(await sessionClient.auth.getUser(), 'Verify session').user.id, user.id);
  return { client: sessionClient, session, user };
}
async function createAccount(role) {
  const email = `${role}-${randomUUID()}@example.com`;
  const { user } = ok(await admin.auth.admin.createUser({ email, password, email_confirm: true }), 'Create local test user');
  const actor = await signIn(email);
  assert.equal(actor.user.id, user.id);
  return { ...actor, email };
}
async function readRow(actor, id) {
  return ok(await actor.from('diaries').select('id,user_id,status,img').eq('id', id).maybeSingle(), 'Read diary');
}
const sign = (id, actor) => fetch(`${url}/functions/v1/diary-image`, {
  method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25_000),
  headers: { apikey: key, 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${actor.session.access_token}` } : {}) },
  body: JSON.stringify({ diaryId: id }),
});
async function hidden(id, actor) {
  const response = await sign(id, actor);
  assert.equal(response.status, 404, `Expected no signed URL; got HTTP ${response.status}`);
  assert.deepEqual(await response.json(), { error: 'Diary image not found' });
}
let matched = 0;
async function verifyDownload(id, path, actor) {
  const response = await sign(id, actor);
  const body = await response.json();
  assert.equal(response.status, 200, `Edge signer HTTP ${response.status}: ${body.error ?? body.message ?? ''}`);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.ok(body.signedUrl.startsWith('/storage/v1/object/sign/'), 'Signer must return a root-relative Storage path');
  const signed = new URL(body.signedUrl, url);
  assert.equal(signed.pathname, `/storage/v1/object/sign/${bucket}/${path}`);
  assert.equal(signed.origin, url);
  assert.ok(signed.searchParams.get('token'));
  const downloaded = await fetch(signed, { redirect: 'error' });
  assert.equal(downloaded.status, 200);
  assert.match(downloaded.headers.get('content-type'), /^image\/png\b/);
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), png);
  matched++;
}

const owner = await createAccount('author');
const reader = await createAccount('reader');
assert.notEqual(owner.user.id, reader.user.id);
const { client: author } = owner;
const storage = createDiaryImageStorageClient(author.storage);
const { path, reference } = await storage.upload(file(), owner.user.id);
const row = ok(await author.from('diaries').insert({ title: 'API diary Storage smoke', img: reference, status: 'draft' }).select('id').single(), 'Insert draft');
const expected = { id: row.id, user_id: owner.user.id, status: 'draft', img: reference };
assert.deepEqual(await readRow(author, row.id), expected);
const ownDownload = ok(await author.storage.from(bucket).download(path), 'Download own private object');
assert.deepEqual(Buffer.from(await ownDownload.arrayBuffer()), png);
assert.ok((await reader.client.storage.from(bucket).upload(`${owner.user.id}/${randomUUID()}.png`, file())).error, 'Reader must not upload in author folder');
assert.ok((await author.from('diaries').insert({ title: 'Missing object', img: `storage://${bucket}/${owner.user.id}/${randomUUID()}.png` })).error?.code === '23514', 'Diary must not attach a missing object');
for (const actor of [anon, reader.client]) {
  assert.equal(await readRow(actor, row.id), null);
  assert.ok((await actor.storage.from(bucket).download(path)).error, 'No direct private-object download');
}
assert.ok(!(await fetch(`${url}/storage/v1/object/public/${bucket}/${path}`)).ok, 'No unauthenticated public object URL');
console.log('PASS draft DB row/pointer and direct Storage ownership ACL');
await verifyDownload(row.id, path, owner);
await hidden(row.id);
await hidden(row.id, reader);
console.log('PASS draft Edge ACL (owner 200, anonymous and independent reader 404)');

ok(await author.from('diaries').update({ status: 'published' }).eq('id', row.id), 'Publish diary');
for (const actor of [author, anon, reader.client]) {
  assert.deepEqual(await readRow(actor, row.id), { ...expected, status: 'published' });
}
await verifyDownload(row.id, path);
await verifyDownload(row.id, path, reader);
assert.ok((await reader.client.storage.from(bucket).download(path)).error, 'Publishing must not make raw objects readable');
console.log('PASS published Edge ACL (anonymous and independent reader 200, raw Storage remains private)');

ok(await author.from('diaries').update({ status: 'draft' }).eq('id', row.id), 'Unpublish diary');
assert.deepEqual(await readRow(author, row.id), expected);
await hidden(row.id);
await hidden(row.id, reader);
assert.deepEqual(await readRow(author, row.id), expected);
assert.equal(await storage.removeIfOwned(reference, owner.user.id), true);
assert.ok((await author.storage.from(bucket).download(path)).error, 'Object should be absent after deletion');
assert.deepEqual(await readRow(author, row.id), expected);
await hidden(row.id, owner);
console.log('PASS unpublishing revokes new signatures; signer denies orphaned attachment');
const digest = createHash('sha256').update(png).digest('hex');
console.log(`PASS ${matched} signed downloads: ${png.length} bytes each; sha256=${digest}`);

if (args.includes('--browser')) {
  const { browserSmoke } = await import('./diary-storage-browser.mjs');
  await browserSmoke({ url, key, png, owner, browserSignIn: async () => (await signIn(owner.email)).session, readRow });
}
