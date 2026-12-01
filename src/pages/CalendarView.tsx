import { LoadingSkeleton } from '@/components/LoadingSkeleton';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { bookingsByDate, calendarBoardDays, shiftMonth } from '@/libs/calendar';
import type { BookingDraft, CalendarBooking } from '@/libs/calendar';
import BookingDeleteDialog from './BookingDeleteDialog';
import BookingEditor from './BookingEditor';
import CalendarDialog from './CalendarDialog';
import styles from './CalendarPage.module.css';

export type BookingState =
  | { status: 'unconnected' | 'loading' }
  | { status: 'error'; onRetry?: () => void }
  | { status: 'ready'; bookings: readonly CalendarBooking[] };

export type CalendarViewProps = {
  bookingState: BookingState;
  /** Optional ISO date in the calendar's display zone (Asia/Seoul). */
  today?: string;
  canEdit?: boolean;
  onCreate?: (draft: BookingDraft, requestId: string) => void | Promise<void>;
  onUpdate?: (id: string, draft: BookingDraft) => void | Promise<void>;
  onDelete?: (id: string) => void | Promise<void>;
  showExecutionBoundary?: boolean;
  daySupplement?: {
    counts: ReadonlyMap<string, number>;
    titles?: ReadonlyMap<string, string>;
    render: (date: string) => ReactNode;
  };
};

const week = ['일', '월', '화', '수', '목', '금', '토'];
const previewLimit = 2;
const emptyBookings: readonly CalendarBooking[] = [];
const seoulDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
});
const monthOf = (date: string) => ({ year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) });
type DialogState = { kind: 'create'; requestId: string } | { kind: 'detail' | 'edit' | 'delete'; id: string; date: string };

export default function CalendarView({ bookingState, today, daySupplement, canEdit = false, onCreate, onUpdate, onDelete, showExecutionBoundary = false }: CalendarViewProps) {
  const currentDate = today ?? seoulDate.format(new Date());
  const [month, setMonth] = useState(() => monthOf(currentDate));
  const [selected, setSelected] = useState(currentDate);
  const days = useMemo(() => calendarBoardDays(month), [month]);
  const bookings = bookingState.status === 'ready' ? bookingState.bookings : emptyBookings;
  const entries = useMemo(() => bookingsByDate(bookings, days), [bookings, days]);
  const monthKey = `${String(month.year).padStart(4, '0')}-${String(month.month).padStart(2, '0')}-`;
  const monthDays = days.filter((date): date is string => !!date?.startsWith(monthKey));
  const bookingCount = monthDays.reduce((total, date) => total + (entries.get(date)?.length ?? 0), 0);
  const diaryCount = monthDays.reduce((total, date) => total + (daySupplement?.counts.get(date) ?? 0), 0);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const daySection = useRef<HTMLElement>(null);
  const wasDialogOpen = useRef(false);
  const detail = dialog?.kind !== 'create' ? dialog : null;
  const activeBooking = detail && entries.get(detail.date)?.find((entry) => entry.id === detail.id);
  const createBooking = canEdit && bookingState.status === 'ready' ? onCreate : undefined;
  const canModify = canEdit && activeBooking && activeBooking.editable !== false;
  const updateBooking = canModify ? onUpdate : undefined;
  const deleteBooking = canModify ? onDelete : undefined;
  const dialogOpen = !!(dialog?.kind === 'create' ? createBooking : activeBooking && (
    detail?.kind === 'edit' ? updateBooking : detail?.kind === 'delete' ? deleteBooking : true
  ));
  if (dialog && !dialogOpen) setDialog(null);

  useLayoutEffect(() => {
    if (wasDialogOpen.current && !dialogOpen) {
      const target = opener.current;
      (target?.isConnected && target.getClientRects().length ? target : daySection.current)?.focus({ preventScroll: true });
    }
    wasDialogOpen.current = dialogOpen;
  }, [dialogOpen]);

  const openDetail = (booking: CalendarBooking, date: string, button: HTMLButtonElement) => {
    opener.current = button;
    setSelected(date);
    setDialog({ kind: 'detail', id: booking.id, date });
  };

  const dismiss = () => setDialog(null);

  const selectDay = (date: string) => {
    if (!date.startsWith(monthKey)) setMonth(monthOf(date));
    setSelected(date);
  };
  const showDay = (date: string) => {
    selectDay(date);
    daySection.current?.focus({ preventScroll: true });
    daySection.current?.scrollIntoView({ block: 'start' });
  };

  const move = (direction: number) => {
    const next = shiftMonth(month, direction);
    setMonth(next);
    setSelected(`${String(next.year).padStart(4, '0')}-${String(next.month).padStart(2, '0')}-01`);
  };

  return <main className={styles.page}>
    <header className={styles.hero}>
      <div><p className={styles.kicker}>Journal &amp; schedule</p><h1>캘린더</h1>
        <p className={styles.intro}>남겨둔 일기와 다가오는 일정을 날짜별로 살펴봅니다.</p></div>
      {bookingState.status === 'ready' && <div className={styles.summary}><strong>{String(bookingCount).padStart(2, '0')}</strong><span>이번 달 예약</span></div>}
    </header>
    <div className={styles.layout}>
    <section className={styles.panel} aria-label="월간 예약 달력">
      <div className={styles.toolbar}>
        <h2 aria-live="polite"><span>{month.year}년</span> <strong>{String(month.month).padStart(2, '0')}</strong><span>월</span></h2>
        <div className={styles.controls}>
        <button type="button" onClick={() => {
          const date = today ?? seoulDate.format(new Date());
          setMonth(monthOf(date));
          setSelected(date);
        }}>오늘</button>
        <button type="button" onClick={() => move(-1)} aria-label="이전 달" disabled={month.year === 1 && month.month === 1}>‹</button>
        <button type="button" onClick={() => move(1)} aria-label="다음 달" disabled={month.year === 9999 && month.month === 12}>›</button>
        </div>
      </div>
      <table className={styles.calendar} aria-label={`${month.year}년 ${month.month}월 날짜`}>
        <thead><tr>{week.map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{Array.from({ length: days.length / 7 }, (_, index) => (
          <tr key={index}>{days.slice(index * 7, index * 7 + 7).map((date, cell) => {
            const dayBookings = date ? entries.get(date) ?? emptyBookings : emptyBookings;
            const count = dayBookings.length;
            const diaryCount = date ? daySupplement?.counts.get(date) ?? 0 : 0;
            const outside = !!date && !date.startsWith(monthKey);
            const diaryTitle = date ? daySupplement?.titles?.get(date) : undefined;
            return <td key={cell} data-selected={date === selected || undefined} data-outside={outside || undefined}>{date && <>
              <button type="button" className={styles.dateButton} onClick={() => selectDay(date)}
                aria-label={`${date}${bookingState.status === 'ready' ? `, 예약 ${count}건` : ''}${diaryCount ? `, 일기 ${diaryCount}개` : ''}`}
                aria-pressed={date === selected} aria-current={date === currentDate ? 'date' : undefined}>
                <span>{Number(date.slice(-2))}</span>
                {(count > 0 || diaryCount > 0) && <span className={styles.markers} aria-hidden="true">
                  {count > 0 && <span className={styles.bookingDot} />}{diaryCount > 0 && <span className={styles.diaryDot} />}
                </span>}
              </button>
              {!outside && (count > 0 || diaryTitle) && <div className={styles.previews}>
                {dayBookings.slice(0, previewLimit).map((booking) => <button type="button" key={booking.id}
                  className={styles.preview} onClick={(event) => openDetail(booking, date, event.currentTarget)}
                  aria-label={`${date} ${booking.title}${booking.repeat === 'weekly' ? ', 매주 반복' : ''}`}>
                  {booking.title}
                </button>)}
                {count > previewLimit && <button type="button" className={styles.more} onClick={() => showDay(date)}
                  aria-label={`${date} 예약 ${count - previewLimit}건 더 보기`}>{count - previewLimit}건 더</button>}
                {diaryTitle && <span className={styles.diaryPreview} aria-hidden="true">{diaryTitle}</span>}
              </div>}
            </>}</td>;
          })}</tr>
        ))}</tbody>
      </table>
      <footer className={styles.boardFooter}>
        <span>{bookingState.status === 'ready' && <>예약 <strong>{bookingCount}</strong>건{daySupplement && ' · '}</>}{daySupplement && <>일기 <strong>{diaryCount}</strong>편</>}</span>
        <span className={styles.legend}><span className={styles.bookingDot} />예약 <span className={styles.diaryDot} />일기</span>
      </footer>
      <div className={styles.dayJump}><button type="button" onClick={() => showDay(selected)}>선택한 날짜의 예약과 일기 보기 ↓</button></div>
    </section>
    <aside ref={daySection} tabIndex={-1} className={styles.selection} aria-label="선택한 날짜">
      <p className={styles.selectionLabel}>Selected day</p>
      <time dateTime={selected} className={styles.selectionDate} aria-live="polite"><span>{selected.slice(0, 4)}</span><strong>{selected.slice(5, 7)}<i>/</i>{selected.slice(8, 10)}</strong></time>
    <section className={styles.entries} aria-label="선택한 날짜의 예약">
      <div className={styles.dayHeading}>
        <h2>예약</h2>
        {createBooking && <button type="button" onClick={(event) => { opener.current = event.currentTarget; setDialog({ kind: 'create', requestId: crypto.randomUUID() }); }}>새 예약</button>}
      </div>
      {bookingState.status === 'unconnected' && <p role="status">예약 데이터가 아직 연결되지 않았어요.</p>}
      {bookingState.status === 'loading' && <LoadingSkeleton shape="rows" label="예약을 불러오는 중이에요." />}
      {bookingState.status === 'error' && <>
        <p role="alert">예약을 불러오지 못했어요.</p>
        {bookingState.onRetry && <button type="button" onClick={bookingState.onRetry}>예약 다시 불러오기</button>}
      </>}
      {bookingState.status === 'ready' && (entries.has(selected) ? <ul className={styles.bookingList}>
        {entries.get(selected)?.map((booking) => <li key={booking.id}>
          <button type="button" className={styles.bookingCard} onClick={(event) => openDetail(booking, selected, event.currentTarget)}>
            <strong>{booking.title}</strong>
            <span>{booking.time ?? '시간 미지정'}{booking.repeat === 'weekly' && ' · 매주 반복'}</span>
          </button>
        </li>)}
      </ul> : <p>이 날짜에 예약이 없어요.</p>)}
    </section>
    {daySupplement?.render(selected)}
    </aside>
    </div>
    {showExecutionBoundary && <p className={styles.boundary}>시간은 한국 표준시(KST) 기준입니다. Hermes 예정 일정은 읽기 전용이며, 이 화면에서는 Hermes 실행 일정을 변경하거나 작업을 실행하지 않아요.</p>}
    {dialog?.kind === 'create' && createBooking && <BookingEditor title="새 예약" initial={{ title: '', date: selected, repeat: 'none' }}
      onSave={(draft) => createBooking(draft, dialog.requestId)} onDismiss={dismiss} onSaved={(draft) => {
        setSelected(draft.date);
        setMonth(monthOf(draft.date));
        dismiss();
      }} />}
    {detail && activeBooking && (detail.kind === 'edit' && updateBooking ? <BookingEditor
      title="예약 수정" initial={activeBooking}
      hint={activeBooking.repeat === 'weekly' ? '이 예약의 반복 일정 전체를 수정해요.' : undefined}
      onSave={(draft) => updateBooking(activeBooking.id, draft)} onDismiss={dismiss} onSaved={dismiss}
    /> : detail.kind === 'delete' && deleteBooking ? <BookingDeleteDialog
      booking={activeBooking} onDelete={deleteBooking}
      onBack={() => setDialog({ ...detail, kind: 'detail' })} onDeleted={dismiss}
    /> : <CalendarDialog title={activeBooking.title} onDismiss={dismiss}>
      <dl className={styles.details}>
        {showExecutionBoundary && <><dt>일정 출처</dt><dd>{activeBooking.editable === false ? 'Hermes 예정 일정 · 읽기 전용' : '공개 캘린더 수동 예약'}</dd></>}
        <dt>예약 날짜</dt><dd>{detail.date}</dd>
        <dt>시간 (KST)</dt><dd>{activeBooking.time ?? '시간 미지정'}</dd>
        <dt>반복</dt><dd>{activeBooking.repeat === 'weekly'
          ? `매주 · ${activeBooking.date} 시작${activeBooking.until ? ` · ${activeBooking.until}까지` : ''}` : '없음'}</dd>
      </dl>
      {activeBooking.description && <p className={styles.description}>{activeBooking.description}</p>}
      {(updateBooking || deleteBooking) && <div className={styles.dialogActions}>
        {updateBooking && <button type="button" onClick={() => setDialog({ ...detail, kind: 'edit' })}>수정</button>}
        {deleteBooking && <button type="button" onClick={() => setDialog({ ...detail, kind: 'delete' })}>삭제</button>}
      </div>}
    </CalendarDialog>)}
  </main>;
}
