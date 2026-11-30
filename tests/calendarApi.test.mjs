import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { createCalendarApi } from '../src/libs/api/calendarBookings.ts';

const id = '33333333-3333-4333-8333-333333333333';
const row = { id, title: 'Weekly fixture', description: null, starts_on: '2027-01-01', starts_at: '00:30:00', recurrence: 'weekly', ends_on: null, source: 'hermes' };
const response = (body, status = 200) => Response.json(body, { status });
function setup(handler) {
  const client = createClient('http://127.0.0.1:1', 'fixture', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => handler(new Request(input, init)) },
  });
  return createCalendarApi(client);
}

test('calendar API selects display fields and marks Hermes bookings read-only', async () => {
  const api = setup((request) => {
    const url = new URL(request.url);
    assert.equal(url.pathname, '/rest/v1/calendar_bookings');
    assert.equal(url.searchParams.get('select'), 'id,title,description,starts_on,starts_at,recurrence,ends_on,source');
    return response(url.searchParams.has('id') ? [] : [row]);
  });
  assert.deepEqual(await api.list(), [{ id, title: row.title, editable: false, date: row.starts_on, time: '00:30', repeat: 'weekly' }]);
});

test('calendar API only writes manual display fields, with a caller-stable create ID', async () => {
  const draft = { title: 'Fixture', date: '2027-01-01', repeat: 'none', prompt: 'must not be sent' };
  const api = setup(async (request) => {
    const url = new URL(request.url);
    assert.equal(url.pathname, '/rest/v1/calendar_bookings');
    if (request.method === 'POST' || request.method === 'PATCH') {
      assert.deepEqual(await request.json(), {
        ...(request.method === 'POST' ? { id } : {}),
        title: 'Fixture', starts_on: '2027-01-01', starts_at: null, description: null, recurrence: 'none', ends_on: null,
      });
    }
    if (request.method !== 'POST') {
      assert.equal(url.searchParams.get('id'), `eq.${id}`);
      assert.equal(url.searchParams.get('source'), 'eq.manual');
    }
    return response({ id });
  });
  await api.create(draft, id);
  await api.update(id, draft);
  await api.remove(id);
});

test('a zero-row update or delete fails instead of reporting a successful save', async () => {
  const api = setup(() => response({ code: 'PGRST116' }, 406));
  await assert.rejects(api.update(id, { title: 'Fixture', date: '2027-01-01', repeat: 'none' }));
  await assert.rejects(api.remove(id));
});

test('create retries only accept a duplicate ID with matching manual fields', async () => {
  const draft = { title: 'Fixture', date: '2027-01-01', repeat: 'none' };
  const api = setup((request) => request.method === 'POST'
    ? response({ code: '23505' }, 409)
    : response({ ...row, title: 'Fixture', source: 'manual', starts_at: null, recurrence: 'none' }));
  await api.create(draft, id);
  await assert.rejects(api.create({ ...draft, title: 'Different' }, id));
});

test('calendar edit capability is checked through the ACL RPC and fails closed', async () => {
  const api = setup((request) => {
    assert.equal(new URL(request.url).pathname, '/rest/v1/rpc/calendar_can_edit');
    return response(true);
  });
  assert.equal(await api.canEdit(), true);
  assert.equal(await setup(() => response(false)).canEdit(), false);
  await assert.rejects(setup(() => response({ code: '42501' }, 403)).canEdit());
});
