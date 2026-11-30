export type Month = { year: number; month: number };

export type BookingDraft = {
  title: string;
  date: string;
  time?: string;
  description?: string;
  repeat: 'none' | 'weekly';
  until?: string;
};

export type CalendarBooking = BookingDraft & { id: string; editable?: boolean };

const weekInMilliseconds = 7 * 24 * 60 * 60 * 1000;

export function bookingsByDate(bookings: readonly CalendarBooking[], days: readonly (string | null)[]) {
  const result = new Map<string, CalendarBooking[]>();
  for (const booking of bookings) {
    if (normalizeDiaryDate(booking.date) !== booking.date) continue;
    const start = Date.parse(booking.date);
    for (const day of days) {
      if (!day) continue;
      const elapsed = Date.parse(day) - start;
      if (day !== booking.date && !(booking.repeat === 'weekly' && elapsed > 0 && elapsed % weekInMilliseconds === 0)) continue;
      if (booking.repeat === 'weekly' && booking.until && day > booking.until) continue;
      const bucket = result.get(day);
      if (bucket) bucket.push(booking);
      else result.set(day, [booking]);
    }
  }
  return result;
}

export function normalizeDiaryDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})([.-])(\d{1,2})\2(\d{1,2})(?:[T ]\d{2}:\d{2}.*)?$/.exec(value.trim());
  if (!match) return null;
  const [, yearText, , monthText, dayText] = match;
  const [year, month, day] = [Number(yearText), Number(monthText), Number(dayText)];
  if (year < 1 || month < 1 || month > 12 || day < 1) return null;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${yearText}-${monthText.padStart(2, '0')}-${dayText.padStart(2, '0')}`;
}

export function diariesByDate<T extends { date: unknown }>(entries: readonly T[]): Map<string, T[]> {
  const result = new Map<string, T[]>();
  for (const entry of entries) {
    const date = normalizeDiaryDate(entry.date);
    if (!date) continue;
    const bucket = result.get(date);
    if (bucket) bucket.push(entry);
    else result.set(date, [entry]);
  }
  return result;
}

export function dateKey(date: Date) {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function shiftMonth({ year, month }: Month, offset: number): Month {
  const index = year * 12 + month - 1 + offset;
  return { year: Math.floor(index / 12), month: ((index % 12) + 12) % 12 + 1 };
}

export function calendarBoardDays({ year, month }: Month): (string | null)[] {
  const first = new Date(0);
  first.setUTCFullYear(year, month - 1, 1);
  const start = 1 - first.getUTCDay();
  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(0);
    day.setUTCFullYear(year, month - 1, start + index);
    return day.getUTCFullYear() >= 1 && day.getUTCFullYear() <= 9999
      ? day.toISOString().slice(0, 10) : null;
  });
}

export function calendarDays({ year, month }: Month): (string | null)[] {
  const first = new Date(0);
  first.setFullYear(year, month - 1, 1);
  const last = new Date(0);
  last.setFullYear(year, month, 0);
  const offset = first.getDay();
  return Array.from({ length: Math.ceil((offset + last.getDate()) / 7) * 7 }, (_, index) => {
    const day = index - offset + 1;
    return day > 0 && day <= last.getDate()
      ? `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : null;
  });
}
