import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDiaries } from '@/hooks/useDiarys';
import { calendarDays, dateKey, shiftMonth } from '@/libs/calendar';
import type { Diary } from '@/libs/supabase/supabase';
import styles from './CalendarPage.module.css';

const week = ['일', '월', '화', '수', '목', '금', '토'];

export default function CalendarPage() {
  const today = dateKey(new Date());
  const [month, setMonth] = useState(() => ({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }));
  const [selected, setSelected] = useState<string | null>(today);
  const days = calendarDays(month);
  const { data, isPending, isError, refetch } = useDiaries();
  const entries = useMemo(() => {
    const byDate = new Map<string, Diary[]>();
    for (const diary of data ?? []) {
      const date = diary.date.replaceAll('.', '-');
      const list = byDate.get(date) ?? [];
      list.push(diary);
      byDate.set(date, list);
    }
    return byDate;
  }, [data]);

  const move = (direction: number) => {
    const next = shiftMonth(month, direction);
    setMonth(next);
    setSelected(calendarDays(next).find((day) => day !== null) ?? null);
  };
  const goToday = () => {
    setMonth({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) });
    setSelected(today);
  };

  return <main className={styles.page}>
    <p className={styles.kicker}>JOURNAL ARCHIVE</p>
    <h1>캘린더</h1>
    <p className={styles.intro}>달력에서 날짜를 골라 그날의 일기를 확인해요.</p>
    <section className={styles.panel} aria-label="일기 달력">
      <div className={styles.toolbar}>
        <button type="button" onClick={() => move(-1)} aria-label="이전 달" disabled={month.year <= 1 && month.month === 1}>‹</button>
        <h2 aria-live="polite">{month.year}년 {month.month}월</h2>
        <button type="button" onClick={() => move(1)} aria-label="다음 달" disabled={month.year >= 9999 && month.month === 12}>›</button>
        <button type="button" onClick={goToday}>오늘</button>
      </div>
      <table className={styles.calendar} aria-label={`${month.year}년 ${month.month}월 날짜`}>
        <thead><tr>{week.map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{Array.from({ length: days.length / 7 }, (_, index) => (
          <tr key={index}>{days.slice(index * 7, index * 7 + 7).map((key, cell) => {
            const count = key && !isError ? entries.get(key)?.length ?? 0 : 0;
            return <td key={cell}>{key && <button type="button" onClick={() => setSelected(key)}
              aria-label={`${key}${count ? `, 일기 ${count}개` : ''}`} aria-pressed={key === selected}
              aria-current={key === today ? 'date' : undefined}>
              <span>{Number(key.slice(-2))}</span>{count > 0 && <span className={styles.count} aria-hidden="true">{count}</span>}
            </button>}</td>;
          })}</tr>
        ))}</tbody>
      </table>
    </section>
    <section className={styles.entries} aria-label="선택한 날짜의 일기">
      <h2>{selected ?? '날짜'}의 일기</h2>
      {isPending ? <p role="status">일기를 불러오는 중이에요.</p> : isError ? <>
        <p role="alert">일기를 불러오지 못했어요.</p><button type="button" onClick={() => void refetch()}>다시 시도</button>
      </> : selected && entries.has(selected) ? <ul>{entries.get(selected)?.map((entry) => (
        <li key={entry.id}><Link to={`/diary/${entry.id}`}>{entry.title}</Link>{entry.status === 'draft' && <small>임시저장</small>}</li>
      ))}</ul> : <p>이 날짜에 표시할 일기가 없어요.</p>}
    </section>
  </main>;
}
