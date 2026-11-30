import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useCalendarBookings } from '@/hooks/useCalendarBookings';
import { useDiaries } from '@/hooks/useDiarys';
import { diariesByDate } from '@/libs/calendar';
import CalendarView from './CalendarView';
import styles from './CalendarPage.module.css';

export default function CalendarPage() {
  const bookingProps = useCalendarBookings();
  const { data, isPending, isError, refetch } = useDiaries();
  const diaries = useMemo(() => diariesByDate(isError ? [] : data ?? []), [data, isError]);
  const counts = useMemo(() => new Map([...diaries].map(([date, entries]) => [date, entries.length])), [diaries]);

  return <CalendarView {...bookingProps} showExecutionBoundary daySupplement={{ counts, render: (date) =>
    <section className={styles.entries} aria-label="선택한 날짜의 일기">
      <h2>{date}의 일기</h2>
      {isPending ? <p role="status">일기를 불러오는 중이에요.</p> : isError ? <>
        <p role="alert">일기를 불러오지 못했어요.</p><button type="button" onClick={() => void refetch()}>다시 시도</button>
      </> : diaries.has(date) ? <ul>{diaries.get(date)?.map((entry) => (
        <li key={entry.id}><Link to={`/diary/${entry.id}`}>{entry.title}</Link>{entry.status === 'draft' && <small>임시저장</small>}</li>
      ))}</ul> : <p>이 날짜에 표시할 일기가 없어요.</p>}
    </section>,
  }} />;
}
