import type { SupabaseClient } from '@supabase/supabase-js';
import type { BookingDraft, CalendarBooking } from '../calendar';
import type { Database, Tables } from '../supabase/database.types';

const fields = 'id,title,description,starts_on,starts_at,recurrence,ends_on,source';
const table = 'calendar_bookings';
type Row = Tables<typeof table>;

function display(row: Row): CalendarBooking {
  return {
    id: row.id, title: row.title, date: row.starts_on, repeat: row.recurrence,
    editable: row.source === 'manual',
    ...(row.description === null ? {} : { description: row.description }),
    ...(row.starts_at === null ? {} : { time: row.starts_at.slice(0, 5) }),
    ...(row.ends_on === null ? {} : { until: row.ends_on }),
  };
}

function payload(draft: BookingDraft) {
  return {
    title: draft.title.trim(), starts_on: draft.date, starts_at: draft.time || null,
    description: draft.description || null, recurrence: draft.repeat,
    ends_on: draft.repeat === 'weekly' ? draft.until || null : null,
  };
}

export function createCalendarApi(client: SupabaseClient<Database>) {
  return {
    async list(signal?: AbortSignal): Promise<CalendarBooking[]> {
      const result: CalendarBooking[] = [];
      let cursor: string | undefined;
      for (;;) {
        let query = client.from(table).select(fields).order('id').limit(200);
        if (cursor) query = query.gt('id', cursor);
        const { data, error } = await (signal ? query.abortSignal(signal) : query);
        if (error) throw error;
        if (!data.length) return result;
        const next = data.at(-1)!.id;
        if (cursor && next <= cursor) throw new Error('Calendar pagination did not advance');
        result.push(...data.map(display));
        cursor = next;
      }
    },
    async canEdit(signal?: AbortSignal): Promise<boolean> {
      const query = client.rpc('calendar_can_edit');
      const { data, error } = await (signal ? query.abortSignal(signal) : query);
      if (error) throw error;
      return data === true;
    },
    async create(draft: BookingDraft, id: string): Promise<void> {
      const input = payload(draft);
      const { error } = await client.from(table).insert({ ...input, id }).select('id').single();
      if (!error) return;
      if (error.code === '23505') {
        // The same request may already have committed before the response was lost.
        const { data } = await client.from(table).select(fields).eq('id', id).eq('source', 'manual').maybeSingle();
        if (data && data.source === 'manual' && data.title === input.title && data.starts_on === input.starts_on
          && (data.starts_at?.slice(0, 5) ?? null) === input.starts_at && data.description === input.description
          && data.recurrence === input.recurrence && data.ends_on === input.ends_on) return;
      }
      throw error;
    },
    async update(id: string, draft: BookingDraft): Promise<void> {
      const { error } = await client.from(table).update(payload(draft)).eq('id', id).eq('source', 'manual').select('id').single();
      if (error) throw error;
    },
    async remove(id: string): Promise<void> {
      const { error } = await client.from(table).delete().eq('id', id).eq('source', 'manual').select('id').single();
      if (error) throw error;
    },
  };
}
