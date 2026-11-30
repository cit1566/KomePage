import { useLayoutEffect, useRef, useState } from 'react';

export default function useBookingWrite() {
  const active = useRef(false);
  const writing = useRef(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const run = async (write: () => void | Promise<void>, onSuccess: () => void) => {
    if (writing.current) return;
    writing.current = true;
    setFailed(false);
    setPending(true);
    try {
      await write();
    } catch {
      if (active.current) setFailed(true);
      return;
    } finally {
      writing.current = false;
      if (active.current) setPending(false);
    }
    if (active.current) onSuccess();
  };

  const dismissUnlessWriting = (dismiss: () => void) => { if (!writing.current) dismiss(); };
  return { pending, failed, run, dismissUnlessWriting };
}
