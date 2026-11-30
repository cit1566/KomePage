import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingsByDate, calendarDays } from '../src/libs/calendar.ts';

const days = (month) => calendarDays({ year: 2026, month });

test('weekly occurrences use the start date as an inclusive anchor across month boundaries', () => {
  const booking = { id: 'weekly', title: '주간 테스트', date: '2026-01-26', repeat: 'weekly' };
  assert.deepEqual([...bookingsByDate([booking], days(1)).keys()], ['2026-01-26']);
  assert.deepEqual([...bookingsByDate([booking], days(2)).keys()], [
    '2026-02-02', '2026-02-09', '2026-02-16', '2026-02-23',
  ]);
});

test('the inclusive end date caps a weekly series', () => {
  const booking = { id: 'weekly', title: '테스트', date: '2026-02-02', repeat: 'weekly', until: '2026-02-16' };
  assert.deepEqual([...bookingsByDate([booking], days(2)).keys()], [
    '2026-02-02', '2026-02-09', '2026-02-16',
  ]);
});

test('an invalid anchor is not silently rolled into a different recurring date', () => {
  const booking = { id: 'invalid', title: '테스트', date: '2026-02-30', repeat: 'weekly' };
  assert.equal(bookingsByDate([booking], days(3)).size, 0);
});
