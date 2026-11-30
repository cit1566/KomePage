import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarDays, dateKey, shiftMonth } from '../src/libs/calendar.ts';

test('leap February includes 29 dates aligned to Sunday-first weeks', () => {
  const cells = calendarDays({year:2024, month:2});
  assert.equal(cells[0], null);
  assert.equal(cells[4], '2024-02-01');
  assert.equal(cells.filter(Boolean).length, 29);
  assert.equal(cells[32], '2024-02-29');
  assert.equal(cells.length % 7, 0);
  assert.equal(calendarDays({year:2100, month:2}).filter(Boolean).length, 28);
});

test('month navigation crosses year boundaries and keys use local dates', () => {
  assert.deepEqual(shiftMonth({year:2026, month:12}, 1), {year:2027, month:1});
  assert.deepEqual(shiftMonth({year:2026, month:1}, -1), {year:2025, month:12});
  assert.equal(dateKey(new Date(2026, 0, 3, 23)), '2026-01-03');
});
