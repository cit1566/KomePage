import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const modulePath = process.env.CALENDAR_PLAYWRIGHT_MODULE;
const { chromium } = await import(modulePath ? pathToFileURL(modulePath).href : 'playwright');
const vite = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false },
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('http://127.0.0.1:1'),
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('browser-fixture'),
    'import.meta.env.VITE_CALENDAR_DB_ENABLED': JSON.stringify('true'),
  },
});
let browser;
try {
  await vite.listen();
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  const out = process.env.CALENDAR_SCREENSHOT_DIR;
  const font = process.env.CALENDAR_SCREENSHOT_FONT_DIR;
  if (out) await mkdir(out, { recursive: true });
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 1040 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.clock.setFixedTime(new Date('2026-12-05T03:00:00Z'));
  const booking = { id: 'f63fc14b-7b53-49ac-82d4-b156d41aa573', title: 'AI·Hermes 토요일 주간 브리핑', description: null, starts_on: '2026-12-05', starts_at: '10:00:00', recurrence: 'weekly', ends_on: null, source: 'hermes' };
  const diary = { id: '49149f52-ef7a-4fd7-b99a-edc9665846fd', title: '겨울의 첫 토요일', date: '2026-12-05', excerpt: '조용히 한 주를 돌아보고 다음 주에 읽을 자료를 골랐습니다.', tag: '기록', status: 'published' };
  const illustrated = { ...diary, id: booking.id, title: '직접 등록한 이미지', date: '2026-12-04', img: `${origin}/test-calendar-cover.svg` };
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (font && u.origin === origin && u.pathname.startsWith('/calendar-font/')) {
      const asset = u.pathname.split('/').at(-1);
      if (asset === 'index.css') return route.fulfill({ path: join(font, asset) });
      if (/^noto-sans-kr-[\w-]+\.woff2$/.test(asset)) return route.fulfill({ path: join(font, 'files', asset) });
    }
    if (u.origin === origin && u.pathname === '/test-calendar-cover.svg') return route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="280"><rect width="800" height="280" fill="#496b76"/></svg>',
    });
    if (u.origin === origin) return route.continue();
    if (u.origin === 'http://127.0.0.1:1') {
      const list = u.pathname === '/rest/v1/calendar_bookings' ? (u.searchParams.has('id') ? [] : [booking])
        : u.pathname === '/rest/v1/diaries' ? [diary, illustrated] : [];
      return route.fulfill({ json: list, headers: { 'access-control-allow-origin': '*' } });
    }
    return route.abort();
  });
  await page.goto(`${origin}/calendar`);
  const main = page.locator('main');
  const board = main.getByRole('region', { name: '월간 예약 달력' });
  const selected = main.getByRole('complementary', { name: '선택한 날짜' });
  const selectedDate = selected.locator('time');
  const popup = main.getByRole('dialog');
  const bookingButton = selected.getByRole('button', { name: /주간 브리핑/ });
  await bookingButton.waitFor();
  await selected.getByRole('link', { name: '겨울의 첫 토요일 일기 읽기' }).waitFor();
  assert.equal(await selected.getByRole('link', { name: '겨울의 첫 토요일 일기 읽기' }).evaluate((el) => getComputedStyle(el).textDecorationLine), 'none');
  assert.equal(await board.locator('tbody td').count(), 42);
  assert.equal(await page.getByRole('link', { name: 'Calendar', exact: true }).getAttribute('href'), '/calendar');
  assert.equal(await page.getByRole('link', { name: 'Issues', exact: true }).getAttribute('href'), '/issues');
  assert.equal(await main.getByRole('button', { name: '새 예약', exact: true }).count(), 0);
  assert.equal(await selectedDate.getAttribute('datetime'), '2026-12-05');
  assert.ok((await selected.boundingBox()).x > (await board.boundingBox()).x);
  const installPreviewFont = async () => {
    if (!font) return;
    await page.addStyleTag({ url: '/calendar-font/index.css' });
    await page.addStyleTag({ content: ':root { --font-display: "Playfair Display", "Noto Sans KR Variable", serif; --font-sans: Inter, "Noto Sans KR Variable", sans-serif; } body { font-family: var(--font-sans); }' });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => Array.from(document.fonts).some((face) => face.family.includes('Noto Sans KR') && face.status === 'loaded')));
  };
  await installPreviewFont();
  const screenshot = async (name) => {
    if (!out) return;
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: join(out, `komepage-calendar-${name}.png`), fullPage: true });
  };
  await screenshot('redesign-desktop');
  const emptyDay = board.getByRole('button', { name: /^2026-12-07,/ });
  const cell = emptyDay.locator('..');
  const normal = await cell.evaluate((el) => getComputedStyle(el).backgroundColor);
  const rect = await cell.boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height - 5);
  assert.equal(await cell.evaluate((el) => el.matches(':hover')), true);
  assert.notEqual(await cell.evaluate((el) => getComputedStyle(el).backgroundColor), normal);
  if (out) await page.screenshot({ path: join(out, 'komepage-calendar-full-cell-hover.png'), fullPage: true });
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height - 5);
  assert.equal(await selectedDate.getAttribute('datetime'), '2026-12-07');
  await board.getByRole('button', { name: /^2026-12-12 AI·Hermes/ }).click();
  await popup.getByText('10:00', { exact: true }).waitFor();
  await popup.getByText('Hermes 예정 일정 · 읽기 전용', { exact: true }).waitFor();
  assert.equal(await popup.getByRole('button', { name: '수정', exact: true }).count(), 0);
  assert.equal(await selectedDate.getAttribute('datetime'), '2026-12-12');
  await page.keyboard.press('Escape');
  await popup.waitFor({ state: 'hidden' });
  assert.match(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), /2026-12-12 AI·Hermes/);
  await board.getByRole('button', { name: /^2027-01-01,/ }).click();
  assert.equal(await selectedDate.getAttribute('datetime'), '2027-01-01');
  assert.equal(await board.getByRole('table', { name: '2027년 1월 날짜' }).count(), 1);
  await board.getByRole('button', { name: '이전 달', exact: true }).click();
  assert.equal(await selectedDate.getAttribute('datetime'), '2026-12-01');
  await board.getByRole('button', { name: '오늘', exact: true }).click();
  await bookingButton.waitFor();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok((await selected.boundingBox()).y > (await board.boundingBox()).y);
  }
  await screenshot('redesign-mobile');
  const menu = page.getByRole('button', { name: '메뉴 열기', exact: true });
  await menu.click();
  const mobileNav = page.getByRole('navigation', { name: '모바일 주요 메뉴' });
  assert.equal(await mobileNav.getByRole('link', { name: /\bCalendar\b/ }).getAttribute('href'), '/calendar');
  assert.equal(await mobileNav.getByRole('link', { name: /\bIssues\b/ }).getAttribute('href'), '/issues');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /선택한 날짜의 예약과 일기 보기/ }).click();
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), '선택한 날짜');
  await page.setViewportSize({ width: 1280, height: 1040 });
  await page.goto(`${origin}/diary`);
  const cards = page.locator('main a').filter({ has: page.locator('article') });
  await cards.first().waitFor();
  assert.equal(await cards.count(), 2);
  assert.deepEqual(await cards.evaluateAll((links) => links.map((link) => getComputedStyle(link).textDecorationLine)), ['none', 'none']);
  const covers = await cards.locator('img').evaluateAll((images) => images.map((image) => image.getBoundingClientRect().height));
  assert.equal(covers.length, 2);
  assert.ok(covers[0] > 0 && Math.abs(covers[0] - covers[1]) < 1);
  const images = cards.locator('img');
  await Promise.all([images.nth(0).evaluate((image) => image.decode()), images.nth(1).evaluate((image) => image.decode())]);
  assert.deepEqual(await images.evaluateAll((elements) => elements.map((el) => getComputedStyle(el).objectFit).sort()), ['contain', 'cover']);
  if (out) {
    await installPreviewFont();
    await page.mouse.move(0, 0);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: join(out, 'komepage-diary-cover-alignment.png'), fullPage: true });
  }
  assert.deepEqual(errors, []);
  console.log('Calendar Chromium: real route with intercepted test data, English desktop/mobile navigation, dates/month boundaries, diary and booking details, read-only popup, focus and responsive layout passed.');
} finally {
  try { await browser?.close(); } finally { await vite.close(); }
}
