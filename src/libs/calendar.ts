export type Month = { year: number; month: number };

export function dateKey(date: Date) {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function shiftMonth({ year, month }: Month, offset: number): Month {
  const index = year * 12 + month - 1 + offset;
  return { year: Math.floor(index / 12), month: ((index % 12) + 12) % 12 + 1 };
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
