import { useState } from 'react';
import type { FormEvent } from 'react';
import useBookingWrite from '@/hooks/useBookingWrite';
import { normalizeDiaryDate } from '@/libs/calendar';
import type { BookingDraft } from '@/libs/calendar';
import CalendarDialog from './CalendarDialog';
import styles from './CalendarPage.module.css';

type Props = {
  title: string;
  initial: BookingDraft;
  hint?: string;
  onSave: (draft: BookingDraft) => void | Promise<void>;
  onSaved: (draft: BookingDraft) => void;
  onDismiss: () => void;
};

export default function BookingEditor({ title, initial, hint, onSave, onSaved, onDismiss }: Props) {
  const [date, setDate] = useState(initial.date);
  const [repeat, setRepeat] = useState(initial.repeat);
  const [validation, setValidation] = useState('');
  const { pending, failed, run, dismissUnlessWriting } = useBookingWrite();
  const error = validation || (failed ? '예약을 저장하지 못했어요. 다시 시도해 주세요.' : '');

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const title = String(fields.get('title') ?? '').trim();
    const time = String(fields.get('time') ?? '');
    const description = String(fields.get('description') ?? '');
    const until = repeat === 'weekly' ? String(fields.get('until') ?? '') : '';
    if (!title) { setValidation('예약 제목을 입력해 주세요.'); return; }
    if (!date || normalizeDiaryDate(date) !== date || (until && (normalizeDiaryDate(until) !== until || until < date))) {
      setValidation('예약 날짜와 반복 종료일을 확인해 주세요.');
      return;
    }
    const draft: BookingDraft = {
      title, date, repeat, ...(time ? { time } : {}), ...(description ? { description } : {}), ...(until ? { until } : {}),
    };
    setValidation('');
    void run(() => onSave(draft), () => onSaved(draft));
  };

  return <CalendarDialog title={title} pending={pending} onDismiss={() => dismissUnlessWriting(onDismiss)}>
    {hint && <p>{hint}</p>}
    <form className={styles.form} onSubmit={submit}>
      <fieldset disabled={pending}>
        <label>공개 제목<input name="title" required maxLength={100} defaultValue={initial.title} /></label>
        <div className={styles.fieldPair}>
          <label>날짜<input type="date" name="date" min="0001-01-01" max="9999-12-31" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
          <label>시간 (KST)<input type="time" name="time" defaultValue={initial.time} /></label>
        </div>
        <label>반복<select name="repeat" value={repeat} onChange={(event) => setRepeat(event.target.value === 'weekly' ? 'weekly' : 'none')}>
          <option value="none">반복 없음</option><option value="weekly">매주 반복</option>
        </select></label>
        <label hidden={repeat !== 'weekly'}>반복 종료일 (선택)<input type="date" name="until" min={date} max="9999-12-31" disabled={repeat !== 'weekly'} defaultValue={initial.until} /></label>
        <label>공개 설명 (선택)<textarea name="description" rows={3} maxLength={500} defaultValue={initial.description} /></label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {pending && <p role="status">예약을 저장하는 중이에요.</p>}
      <div className={styles.dialogActions}><button type="submit" disabled={pending}>저장</button></div>
    </form>
  </CalendarDialog>;
}
