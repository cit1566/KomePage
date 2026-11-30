/// <reference types="vite/client" />
import { useState } from 'react';

import CalendarView from '../../src/pages/CalendarView';
import type { BookingState } from '../../src/pages/CalendarView';
import type { BookingDraft, CalendarBooking } from '../../src/libs/calendar';
import '../../src/styles/theme.css';
import '../../src/styles/global.css';
import '../../src/App.css';

const fixture: CalendarBooking[] = [
  { id: 'weekly', title: '반복 예약 테스트', date: '2026-11-30', time: '09:30', repeat: 'weekly', until: '2026-12-21', description: '상세 설명 테스트' },
  { id: 'one', title: '한 번 예약 테스트', date: '2026-12-07', time: '11:00', repeat: 'none' },
  { id: 'read-only', title: '읽기 전용 테스트', date: '2026-12-07', repeat: 'none', editable: false },
  { id: 'long', title: '긴제목테스트'.repeat(18), date: '2026-12-07', time: '13:30', repeat: 'none' },
];

const params = new URLSearchParams(location.search);

export default function Fixture() {
  const [bookings, setBookings] = useState(() => params.has('empty') ? [] : fixture);
  const [calls, setCalls] = useState<unknown[]>([]);
  const [status, setStatus] = useState(() => params.get('status'));
  const bookingState: BookingState = status === 'error'
    ? { status, onRetry: () => { setCalls((old) => [...old, 'retry']); setStatus(null); } }
    : status === 'loading' ? { status } : { status: 'ready', bookings };
  const commands = {
    canEdit: params.get('edit') === '1',
    onCreate: async (draft: BookingDraft) => {
      setCalls((old) => [...old, ['create', draft]]);
      if (params.has('fail')) throw new Error('raw internal error must not appear');
      setBookings((old) => [...old, { ...draft, id: `new-${old.length}` }]);
    },
    onUpdate: async (id: string, draft: BookingDraft) => {
      setCalls((old) => [...old, ['update', id, draft]]);
      if (params.has('fail')) throw new Error('raw internal error must not appear');
      setBookings((old) => old.map((item) => item.id === id ? { ...draft, id, editable: item.editable } : item));
    },
    onDelete: async (id: string) => {
      setCalls((old) => [...old, ['delete', id]]);
      if (params.has('slow')) await new Promise<void>((resolve) => window.addEventListener('fixture-release-delete', () => resolve(), { once: true }));
      if (params.has('fail')) throw new Error('raw internal error must not appear');
      setBookings((old) => old.filter((item) => item.id !== id));
    },
  };
  return <div className="main_wrraper">
    <CalendarView today="2026-12-07" bookingState={bookingState} {...commands} />
    <output id="fixture-calls" hidden>{JSON.stringify(calls)}</output>
  </div>;
}
