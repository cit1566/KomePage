import { useId, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import styles from './CalendarPage.module.css';

type Props = { title: string; pending?: boolean; onDismiss: () => void; children: ReactNode };

export default function CalendarDialog({ title, pending, onDismiss, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useLayoutEffect(() => { heading.current?.focus(); }, [title]);

  // Native close requests may be non-cancelable; disable them while a write is in flight.
  return <dialog ref={ref} aria-labelledby={id} className={styles.dialog}
    closedby={pending ? 'none' : undefined}
    onCancel={(event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!pending) onDismiss();
    }}
    onClose={(event) => {
      const dialog = event.currentTarget;
      if (pending && dialog.isConnected && !dialog.open) {
        dialog.showModal();
        heading.current?.focus();
      }
    }}>
    <div className={styles.dialogHeader}>
      <h2 ref={heading} tabIndex={-1} id={id}>{title}</h2>
      <button type="button" onClick={onDismiss} disabled={pending}>닫기</button>
    </div>
    {children}
  </dialog>;
}
