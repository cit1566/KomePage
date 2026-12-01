import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';

test('pending diary and calendar routes reserve the content region without hiding their structure', async t => {
  const vite = await createServer({ server: { middlewareMode: true, watch: null, ws: false }, define: { 'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('http://127.0.0.1:1'), 'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('fixture'), 'import.meta.env.VITE_CALENDAR_DB_ENABLED': 'true' } });
  t.after(() => vite.close());
  for (const [page, shapes, visible] of [['DiaryPage', ['cards'], '<h1>Diary</h1>'], ['DiaryDetailPage', ['detail'], null], ['CalendarPage', ['rows'], '선택한 날짜의 일기']]) {
    const { default: Page } = await vite.ssrLoadModule(`/src/pages/${page}.tsx`);
    const client = new QueryClient();
    const html = renderToString(h(QueryClientProvider, { client }, h(MemoryRouter, { initialEntries: ['/fixture'] }, h(Routes, null, h(Route, { path: '/:id', element: h(Page) })))));
    client.clear();
    for (const shape of shapes) assert.match(html, new RegExp(`data-loading-shape="${shape}"`), page);
    if (visible) assert.ok(html.includes(visible), page);
    assert.match(html, /role="status"/);
    assert.match(html, /aria-hidden="true"/);
  }
});
