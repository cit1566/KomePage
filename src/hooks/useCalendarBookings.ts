import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '@/hooks/useDiarys';
import { createCalendarApi } from '@/libs/api/calendarBookings';
import type { BookingDraft } from '@/libs/calendar';
import { isSupabaseConfigured, supabase } from '@/libs/supabase/supabase';
import type { CalendarViewProps } from '@/pages/CalendarView';

const api = createCalendarApi(supabase);
const bookingsKey = ['calendar', 'bookings'] as const;
const enabled = isSupabaseConfigured && import.meta.env.VITE_CALENDAR_DB_ENABLED === 'true';

type BookingProps = Pick<CalendarViewProps, 'bookingState' | 'canEdit' | 'onCreate' | 'onUpdate' | 'onDelete'>;

export function useCalendarBookings(): BookingProps {
  const client = useQueryClient();
  const auth = useCurrentUser();
  const viewer = auth.isSuccess && auth.data?.id;
  const list = useQuery({ queryKey: bookingsKey, enabled, queryFn: ({ signal }) => api.list(signal) });
  const permission = useQuery({
    queryKey: ['calendar', 'edit', viewer],
    queryFn: ({ signal }) => api.canEdit(signal),
    enabled: enabled && !!viewer,
    retry: false,
  });
  const canEdit = !!viewer && permission.isSuccess && permission.data === true;
  const write = async (perform: () => Promise<void>) => {
    try {
      await perform();
    } finally {
      // Refresh even on ambiguous errors (e.g. a response lost after commit).
      await client.invalidateQueries({ queryKey: bookingsKey });
    }
  };

  if (!enabled) return { bookingState: { status: 'unconnected' } };
  if (list.isError) return { bookingState: { status: 'error', onRetry: () => { void list.refetch(); } } };
  if (!list.data) return { bookingState: { status: 'loading' } };
  return {
    bookingState: { status: 'ready', bookings: list.data },
    canEdit,
    onCreate: (draft: BookingDraft, requestId: string) => write(() => api.create(draft, requestId)),
    onUpdate: (id: string, draft: BookingDraft) => write(() => api.update(id, draft)),
    onDelete: (id: string) => write(() => api.remove(id)),
  };
}
