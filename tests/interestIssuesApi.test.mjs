import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';

const viewer = { id: 'owner-fixture', token: 'actor-fixture' };
const issue = { id: 'row-fixture', title: 'Test issue', url: '', note: 'Test note', category: '기술' };

async function setup(respond) {
  const { createInterestIssuesApi } = await import('../src/libs/api/interestIssues.ts');
  const requests = [];
  const sdk = createClient('http://127.0.0.1:1', 'public-fixture', {
    accessToken: async () => 'different-session-token',
    global: { fetch: async (url, options) => {
      const request = new Request(url, options);
      requests.push(request);
      return respond(request);
    } },
  });
  return { api: createInterestIssuesApi(sdk, viewer), requests };
}

const json = (data, status = 200, headers) => Response.json(data, { status, headers });

test('lists issue fields for the captured viewer even when the client token changes', async () => {
  const savedIssue = { ...issue, created_at: '2026-11-30T03:40:00Z' };
  const { api, requests } = await setup(() => json([savedIssue], 200, { 'content-range': '0-0/1' }));
  assert.deepEqual(await api.list(), [savedIssue]);
  assert.equal(requests.length, 1);
  const url = new URL(requests[0].url);
  assert.equal(url.pathname, '/rest/v1/interest_issues');
  assert.equal(url.searchParams.get('user_id'), 'eq.owner-fixture');
  assert.equal(url.searchParams.get('select'), 'id,title,url,note,category,created_at');
  assert.equal(url.searchParams.get('order'), 'created_at.desc,id.desc');
  assert.equal(requests[0].headers.get('authorization'), 'Bearer actor-fixture');
});

test('create sends only authored fields under the captured account', async () => {
  const { api, requests } = await setup(() => json([{ id: issue.id }], 201));
  const { id: ignored, ...fields } = issue;
  assert.equal(ignored, issue.id);
  await api.create({ ...issue, user_id: 'wrong', created_at: 'wrong', updated_at: 'wrong', extra: 'wrong' });
  assert.equal(requests[0].method, 'POST');
  assert.equal(requests[0].headers.get('authorization'), 'Bearer actor-fixture');
  assert.deepEqual(await requests[0].json(), fields);
});

test('update is scoped to row and owner and does not claim success for a missing row', async () => {
  const { api, requests } = await setup(() => json([]));
  const fields = { title: issue.title, url: issue.url, note: issue.note, category: issue.category };
  await assert.rejects(api.update(issue.id, { ...issue, user_id: 'wrong', updated_at: 'wrong' }), /Expected one updated issue/);
  assert.equal(requests[0].method, 'PATCH');
  const params = new URL(requests[0].url).searchParams;
  assert.equal(params.get('id'), 'eq.row-fixture');
  assert.equal(params.get('user_id'), 'eq.owner-fixture');
  assert.equal(requests[0].headers.get('authorization'), 'Bearer actor-fixture');
  assert.deepEqual(await requests[0].json(), fields);
});

test('delete is scoped to the captured owner and does not claim success for zero rows', async () => {
  const { api, requests } = await setup(() => json([]));
  await assert.rejects(api.remove(issue.id), /Expected one deleted issue/);
  const [request] = requests;
  assert.equal(request.method, 'DELETE');
  const params = new URL(request.url).searchParams;
  assert.equal(params.get('id'), 'eq.row-fixture');
  assert.equal(params.get('user_id'), 'eq.owner-fixture');
  assert.equal(request.headers.get('authorization'), 'Bearer actor-fixture');
  assert.equal(request.body, null);
});
