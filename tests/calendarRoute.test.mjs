import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

test('the real calendar route renders public server bookings and only approved viewers get create UI', async (t) => {
  const vite = await createServer({
    server: { middlewareMode: true, watch: null, ws: false },
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('http://127.0.0.1:1'),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('fixture'),
      'import.meta.env.VITE_CALENDAR_DB_ENABLED': JSON.stringify('true'),
    },
  });
  t.after(() => vite.close());
  const { default: CalendarPage } = await vite.ssrLoadModule('/src/pages/CalendarPage.tsx');
  const render = (viewer, allowed) => {
    const client = new QueryClient();
    client.setQueryData(['auth', 'user'], viewer ? { id: viewer } : null);
    client.setQueryData(['diaries', 'list', viewer, null], []);
    client.setQueryData(['calendar', 'bookings'], [{ id: 'fixture', date: today, title: 'Public server event', repeat: 'none' }]);
    if (viewer) client.setQueryData(['calendar', 'edit', viewer], allowed);
    const html = renderToString(h(QueryClientProvider, { client }, h(MemoryRouter, null, h(CalendarPage))));
    client.clear();
    return html;
  };
  const publicPage = render(null, false);
  assert.match(publicPage, /Public server event/);
  assert.doesNotMatch(publicPage, /새 예약/);
  assert.doesNotMatch(render('not-allowed', false), /새 예약/);
  assert.match(render('editor', true), /새 예약/);
  assert.match(publicPage, /실행 일정을 변경하거나 작업을 실행하지 않아요/);
  assert.match(publicPage, /선택한 날짜의 일기/);
});
