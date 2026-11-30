import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { bookingsByDate, calendarDays } from '../src/libs/calendar.ts';

const cli = fileURLToPath(new URL('../scripts/export-calendar-hermes.mjs', import.meta.url));
const approval = { job_id: '0123456789ab', id: '01234567-89ab-4def-8123-777777777777', title: 'Approved fixture' };
const job = {
  id: approval.job_id, name: 'PRIVATE NAME', prompt: 'PRIVATE PROMPT', deliver: 'PRIVATE TARGET',
  enabled: true, state: 'scheduled', repeat: { times: null, completed: 0 },
  schedule: { kind: 'cron', expr: '30 15 * * 4' }, timezone: 'UTC', next_run_at: '2026-12-31T15:30:00Z',
};
function run(t, jobs, catalog, exportSnapshot = false) {
  const folder = mkdtempSync(join(tmpdir(), 'kome-calendar-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const source = join(folder, 'source.json');
  const approved = join(folder, 'approved.json');
  writeFileSync(source, JSON.stringify({ jobs }));
  writeFileSync(approved, JSON.stringify(catalog));
  const result = spawnSync(process.execPath, [cli, source, approved, ...(exportSnapshot ? ['--snapshot'] : [])], { encoding: 'utf8' });
  assert.equal(readFileSync(source, 'utf8'), JSON.stringify({ jobs }));
  assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE|0123456789ab/);
  return result;
}

test('only approved active weekly jobs enter a KST snapshot across the year boundary', (t) => {
  const result = run(t, [job, { ...job, id: 'fedcba987654' }], [approval], true);
  assert.equal(result.status, 0, result.stderr);
  const expected = { id: approval.id, title: approval.title, starts_on: '2027-01-01', starts_at: '00:30' };
  assert.deepEqual(JSON.parse(result.stdout), [expected]);
  const rerun = run(t, [job], [approval], true);
  assert.equal(rerun.stdout, result.stdout);
  const booking = { id: expected.id, title: expected.title, date: expected.starts_on, time: expected.starts_at, repeat: 'weekly' };
  assert.equal(bookingsByDate([booking], calendarDays({ year: 2026, month: 12 })).size, 0);
  assert.equal(bookingsByDate([booking], calendarDays({ year: 2027, month: 1 })).size, 5);
});

test('source dry-run counts supported schedules without authorizing their publication', (t) => {
  const result = run(t, [job, { ...job, id: 'fedcba987654', timezone: 'America/New_York' }], []);
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), {
    sourceRead: true, activeWeekly: 2, supportedWeekly: 1, approved: 0, publishable: 0, missing: 0, unsupported: 0,
  });
  const refused = run(t, [job], [], true);
  assert.equal(refused.status, 1);
  assert.equal(refused.stdout, '');
});

test('a corrupt or missing approved job refuses the entire snapshot rather than pruning other rows', (t) => {
  for (const malformed of [
    [],
    [{ ...job, timezone: 'America/New_York' }],
    [{ ...job, next_run_at: '2026-12-31T15:30:00' }],
    [{ ...job, next_run_at: '2026-12-31T14:30:00Z' }],
    [{ ...job, schedule: { kind: 'cron', expr: '30 15 * * 2' }, next_run_at: '2027-02-30T15:30:00Z' }],
    [{ ...job, schedule: { kind: 'cron', expr: '0 0 * * 5' }, next_run_at: '2026-12-31T24:00:00Z' }],
    [{ ...job, repeat: { times: 2 } }],
  ]) {
    const { status, stdout } = run(t, malformed, [approval], true);
    assert.equal(status, 1);
    assert.equal(stdout, '');
  }
});

test('a paused approved job drops out without exporting source metadata', (t) => {
  const result = run(t, [{ ...job, state: 'paused', enabled: false }], [approval], true);
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), []);
});
