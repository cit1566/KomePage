import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { LoadingSkeleton } from '@/components/LoadingSkeleton';
import { useCalendarBookings } from '@/hooks/useCalendarBookings';
import { useDiaries } from '@/hooks/useDiarys';
import { diariesByDate } from '@/libs/calendar';
import CalendarView from './CalendarView';
import styles from './CalendarPage.module.css';

export default function CalendarPage() {
  const bookingProps = useCalendarBookings();
  const { data, isLoading, isError, refetch } = useDiaries();
  const diaries = useMemo(() => diariesByDate(isError ? [] : data ?? []), [data, isError]);
  const counts = useMemo(() => new Map([...diaries].map(([date, entries]) => [date, entries.length])), [diaries]);
  const titles = useMemo(() => new Map([...diaries].map(([date, entries]) => [date, entries[0].title])), [diaries]);

  return <CalendarView {...bookingProps} showExecutionBoundary daySupplement={{ counts, titles, render: (date) =>
    <section className={styles.entries} aria-label="선택한 날짜의 일기">
      <h2>일기</h2>
      {isLoading ? <LoadingSkeleton shape="rows" label="일기를 불러오는 중이에요." /> : isError ? <>
        <p role="alert">일기를 불러오지 못했어요.</p><button type="button" onClick={() => void refetch()}>다시 시도</button>
      </> : diaries.has(date) ? <ul>{diaries.get(date)?.map((entry) => (
        <li key={entry.id} className={styles.diaryEntry}>
          <span>{entry.tag}{entry.tag && entry.status === 'draft' ? ' · ' : ''}{entry.status === 'draft' && '임시저장'}</span>
          <h3>{entry.title}</h3>
          {entry.excerpt && <p>{entry.excerpt}</p>}
          <Link to={`/diary/${entry.id}`} aria-label={`${entry.title} 일기 읽기`}>일기 읽기 <span aria-hidden="true">→</span></Link>
        </li>
      ))}</ul> : <p>이 날짜에 표시할 일기가 없어요.</p>}
    </section>,
  }} />;
}
