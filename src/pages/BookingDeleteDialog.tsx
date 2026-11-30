import useBookingWrite from '@/hooks/useBookingWrite';
import type { CalendarBooking } from '@/libs/calendar';
import CalendarDialog from './CalendarDialog';
import styles from './CalendarPage.module.css';

type Props = {
  booking: CalendarBooking;
  onDelete: (id: string) => void | Promise<void>;
  onBack: () => void;
  onDeleted: () => void;
};

export default function BookingDeleteDialog({ booking, onDelete, onBack, onDeleted }: Props) {
  const { pending, failed, run, dismissUnlessWriting } = useBookingWrite();
  const cancel = () => dismissUnlessWriting(onBack);

  return <CalendarDialog title="예약 삭제 확인" pending={pending} onDismiss={cancel}>
    <p><strong>{booking.title}</strong>{booking.repeat === 'weekly' ? ' 반복 일정 전체를 삭제할까요?' : ' 예약을 삭제할까요?'}</p>
    {pending && <p role="status">예약을 삭제하는 중이에요.</p>}
    {failed && <p role="alert">예약을 삭제하지 못했어요. 다시 시도해 주세요.</p>}
    <div className={styles.dialogActions}>
      <button type="button" disabled={pending} onClick={cancel}>취소</button>
      <button type="button" disabled={pending} onClick={() => void run(() => onDelete(booking.id), onDeleted)}>삭제 확인</button>
    </div>
  </CalendarDialog>;
}
