import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarBoardDays } from '../src/libs/calendar.ts';
import { calendarDays, dateKey, diariesByDate, normalizeDiaryDate, shiftMonth } from '../src/libs/calendar.ts';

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

test('calendar cells match legacy dotted and unpadded diary dates without shifting days', () => {
  const entries = [{ date: '2026.3.9' }, { date: '2026-3-9' }, { date: '2026-03-09T23:00:00-05:00' }, { date: '2026.2.29' }];
  const date = calendarDays({ year: 2026, month: 3 }).find((key) => key === '2026-03-09');
  assert.deepEqual(diariesByDate(entries).get(date), entries.slice(0, 3));
  assert.equal(diariesByDate(entries).size, 1);
  assert.equal(normalizeDiaryDate('2024.2.29'), '2024-02-29');
  for (const invalid of ['0000-01-01', '2026-13-01', '2026-04-31', '2026-03-091', null]) assert.equal(normalizeDiaryDate(invalid), null);
});
test('the six-week board includes navigable adjacent dates without leaving the supported year range', () => {
  const january = calendarBoardDays({ year: 2027, month: 1 });
  assert.equal(january.length, 42);
  assert.equal(january[0], '2026-12-27');
  assert.equal(january[41], '2027-02-06');
  assert.equal(calendarBoardDays({ year: 2024, month: 2 }).includes('2024-02-29'), true);
  assert.equal(calendarBoardDays({ year: 1, month: 1 })[0], null);
  assert.equal(calendarBoardDays({ year: 9999, month: 12 })[41], null);
});
