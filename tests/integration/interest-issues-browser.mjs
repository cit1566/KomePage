import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

async function setBrowserSession(page, session) {
  await page.evaluate(async ({ access_token, refresh_token }) => {
    const { supabase } = await import('/src/libs/supabase/supabase.ts');
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error) throw new Error('Fixture session could not be installed');
  }, { access_token: session.access_token, refresh_token: session.refresh_token });
}

export async function browserSmoke({ supabaseUrl, key, step, client, signIn, accountA, accountB, entryB }) {
  const spec = process.env.ISSUES_PLAYWRIGHT_MODULE;
  const { chromium } = await import(spec?.startsWith('/') ? pathToFileURL(spec).href : spec ?? 'playwright-core');
  process.env.VITE_SUPABASE_URL = supabaseUrl;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = key;
  const vite = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  let browser;
  try {
    await vite.listen();
    const url = `http://127.0.0.1:${vite.httpServer.address().port}/issues`;
    browser = await chromium.launch({ executablePath: process.env.ISSUES_CHROMIUM || undefined });
    const context = await browser.newContext();
    // No real-world URLs or assets are needed for this test.
    await context.route('**/*', (route) => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    const page = await context.newPage();
    const pageErrors = [];
    context.on('weberror', ({ error }) => pageErrors.push(error.name));
    page.setDefaultTimeout(6000);
    const legacy = '[{"id":"legacy-1","title":"Legacy private fixture","url":"","note":"Local note","category":"기술"}]';
    await page.addInitScript((raw) => {
      if (sessionStorage.getItem('smoke-legacy-seeded')) return;
      localStorage.setItem('kome.interest-issues.v1', raw);
      sessionStorage.setItem('smoke-legacy-seeded', 'true');
    }, legacy);
    const requests = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/rest/v1/interest_issues') requests.push(request.method());
    });
    step('anonymous gate and untouched legacy data');
    await page.goto(url);
    const main = page.locator('main');
    const login = main.getByRole('link', { name: '로그인', exact: true });
    await login.waitFor();
    assert.equal(await login.getAttribute('href'), '/login?returnTo=%2Fissues');
    assert.equal(await main.getByRole('heading', { name: 'Legacy private fixture' }).count(), 0);
    assert.equal(await main.getByRole('button', { name: '이슈 추가' }).count(), 0);
    assert.deepEqual(requests, []);
    assert.equal(await page.evaluate(() => localStorage.getItem('kome.interest-issues.v1')), legacy);

    step('authenticated owner read and account switch');
    await setBrowserSession(page, await signIn(client(), accountB));
    const bTitle = main.getByRole('heading', { name: entryB.title });
    await bTitle.waitFor();
    assert.equal(await main.getByRole('heading', { name: 'Legacy private fixture' }).count(), 0);
    await main.getByRole('searchbox').fill('unmatched');
    await main.getByText('검색 조건과 일치하는 이슈가 없어요.').waitFor();
    await setBrowserSession(page, await signIn(client(), accountA));
    await main.getByText('저장한 이슈가 없어요. 첫 이슈를 추가해 보세요.').waitFor();
    assert.equal(await bTitle.count(), 0);
    assert.equal(await main.getByRole('searchbox').inputValue(), '');
    assert.equal(await page.evaluate(() => localStorage.getItem('kome.interest-issues.v1')), legacy);

    step('reject an empty title');
    const aTitle = '전기차 배터리 재활용, 어디까지 왔을까?';
    const add = main.getByRole('button', { name: '이슈 추가', exact: true });
    await add.click();
    await main.getByRole('alert').filter({ hasText: '제목을 1~120자로 입력해 주세요.' }).waitFor();
    step('fill authored fields');
    await main.getByLabel('제목', { exact: true }).fill(aTitle);
    step('choose category');
    await main.locator('form select').selectOption('기술');
    step('fill source link and note');
    await main.getByLabel('출처 링크 (선택)', { exact: true }).fill('https://example.com/fixture-source');
    await main.getByLabel('메모 (선택)', { exact: true }).fill('브라우저 메모');
    const beforeCreate = requests.length;
    step('create then render refetched row');
    await add.click();
    await main.getByRole('heading', { name: aTitle }).waitFor();
    await main.getByText('이슈를 추가했어요.').waitFor();
    assert.deepEqual(requests.slice(beforeCreate), ['POST', 'GET']);
    step('editorial archive layout and stored metadata');
    const saved = main.locator('li').filter({ has: page.getByRole('heading', { name: aTitle }) });
    assert.ok(Number.isFinite(Date.parse(await saved.locator('time').getAttribute('datetime'))));
    await saved.getByText('example.com', { exact: true }).waitFor();
    await main.getByText('총 1개', { exact: true }).waitFor();
    const formRegion = main.getByRole('region', { name: '새 이슈 추가' });
    const archiveRegion = main.getByRole('region', { name: '저장한 이슈' });
    const desktop = page.viewportSize();
    const editorOnDesktop = await formRegion.boundingBox();
    const archiveOnDesktop = await archiveRegion.boundingBox();
    assert.ok(editorOnDesktop && archiveOnDesktop && archiveOnDesktop.x >= editorOnDesktop.x + editorOnDesktop.width);
    const desktopNav = page.getByRole('navigation', { name: '주요 메뉴', exact: true });
    const accountAction = page.getByRole('link', { name: '새 기록', exact: true });
    const logout = page.getByRole('button', { name: '로그아웃', exact: true });
    for (const width of [840, 900, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      const navBox = await desktopNav.boundingBox();
      const actionBox = await accountAction.boundingBox();
      const logoutBox = await logout.boundingBox();
      assert.ok(navBox && actionBox && logoutBox && navBox.x + navBox.width < actionBox.x && actionBox.x + actionBox.width <= logoutBox.x, `${width}px: header regions overlap`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.setViewportSize({ width: 839, height: 844 });
    assert.equal(await desktopNav.isVisible(), false);
    assert.equal(await page.getByRole('button', { name: '메뉴 열기' }).isVisible(), true);
    await page.setViewportSize(desktop);
    const testTitle = formRegion.getByLabel('제목', { exact: true });
    const idleBorder = await testTitle.evaluate((el) => getComputedStyle(el).borderBottomColor);
    await testTitle.focus();
    assert.deepEqual(await testTitle.evaluate((el) => [getComputedStyle(el).boxShadow, getComputedStyle(el).outlineStyle]), ['none', 'none']);
    assert.notEqual(await testTitle.evaluate((el) => getComputedStyle(el).borderBottomColor), idleBorder);
    const searchBox = archiveRegion.getByRole('searchbox');
    await searchBox.focus();
    assert.deepEqual(await searchBox.evaluate((el) => [getComputedStyle(el).boxShadow, getComputedStyle(el).outlineStyle, getComputedStyle(el.parentElement).outlineWidth]), ['none', 'none', '2px']);
    await searchBox.blur();
    const source = saved.getByRole('link');
    await source.hover();
    assert.equal(await source.evaluate((el) => getComputedStyle(el).textDecorationLine), 'none');

    const screenshotDir = process.env.ISSUES_SCREENSHOT_DIR;
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      const fontDir = process.env.ISSUES_SCREENSHOT_FONT_DIR;
      if (fontDir) {
        await page.route('**/issue-preview-font/**', async (route) => {
          const asset = new URL(route.request().url()).pathname.split('/').at(-1);
          if (asset === 'index.css') await route.fulfill({ path: join(fontDir, asset) });
          else if (/^noto-sans-kr-[\w-]+\.woff2$/.test(asset)) await route.fulfill({ path: join(fontDir, 'files', asset) });
          else await route.abort();
        });
        await page.addStyleTag({ url: '/issue-preview-font/index.css' });
        await page.addStyleTag({ content: ':root { --font-display: "Playfair Display", "Noto Sans KR Variable", serif !important; --font-sans: Inter, "Noto Sans KR Variable", sans-serif !important; } body { font-family: var(--font-sans); }' });
        await page.evaluate(() => document.fonts.ready);
        assert.ok(await page.evaluate(() => Array.from(document.fonts).some((font) => font.family.includes('Noto Sans KR') && font.status === 'loaded')));
      }
      await page.mouse.move(0, 0);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      await page.screenshot({ path: join(screenshotDir, 'komepage-issues-desktop.png'), fullPage: true });
      await page.setViewportSize({ width: 900, height: 950 });
      await searchBox.focus();
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({ path: join(screenshotDir, 'komepage-issues-focus-and-header.png'), fullPage: true });
      await searchBox.blur();
    }
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const editorOnMobile = await formRegion.boundingBox();
      const archiveOnMobile = await archiveRegion.boundingBox();
      assert.ok(editorOnMobile && archiveOnMobile && archiveOnMobile.y >= editorOnMobile.y + editorOnMobile.height);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (width === 390 && screenshotDir) {
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.screenshot({ path: join(screenshotDir, 'komepage-issues-mobile.png'), fullPage: true });
      }
    }
    await page.setViewportSize(desktop);
    step('filter authored fields and source URL');
    assert.equal(await main.getByRole('link', { name: `${aTitle} 출처 열기 (새 탭)` }).getAttribute('href'), 'https://example.com/fixture-source');
    for (const searchText of ['배터리 재활용', '브라우저 메모', 'fixture-source']) {
      await main.getByRole('searchbox').fill(searchText);
      await main.getByRole('heading', { name: aTitle }).waitFor();
    }
    await main.getByLabel('분류 필터').selectOption('사회');
    await main.getByText('검색 조건과 일치하는 이슈가 없어요.').waitFor();
    await main.getByLabel('분류 필터').selectOption('기술');
    await main.getByRole('heading', { name: aTitle }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('kome.interest-issues.v1')), legacy);

    step('edit preserves unchanged fields and refetches');
    const updated = 'Browser updated fixture';
    await main.getByRole('button', { name: `${aTitle} 수정` }).click();
    const titleInput = main.getByLabel('제목', { exact: true });
    assert.equal(await titleInput.inputValue(), aTitle);
    await titleInput.fill(updated);
    const beforeEdit = requests.length;
    await main.getByRole('button', { name: '변경 저장' }).click();
    await main.getByRole('heading', { name: updated }).waitFor();
    await main.getByText('이슈를 수정했어요.').waitFor();
    await main.getByText('브라우저 메모', { exact: true }).waitFor();
    assert.deepEqual(requests.slice(beforeEdit), ['PATCH', 'GET']);
    assert.equal(await main.getByRole('link', { name: `${updated} 출처 열기 (새 탭)` }).getAttribute('href'), 'https://example.com/fixture-source');

    step('fresh Chromium context reads independently authenticated data');
    const fresh = await browser.newContext();
    fresh.on('weberror', ({ error }) => pageErrors.push(error.name));
    await fresh.route('**/*', (route) => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    const freshPage = await fresh.newPage();
    freshPage.setDefaultTimeout(6000);
    await freshPage.goto(url);
    const freshMain = freshPage.locator('main');
    await freshMain.getByRole('link', { name: '로그인', exact: true }).waitFor();
    await setBrowserSession(freshPage, await signIn(client(), accountA));
    await freshMain.getByRole('heading', { name: updated }).waitFor();
    await freshMain.getByText('브라우저 메모', { exact: true }).waitFor();
    assert.equal(await freshPage.evaluate(() => localStorage.getItem('kome.interest-issues.v1')), null);

    step('cancel deletion then confirm and refetch');
    const deleteButton = freshMain.getByRole('button', { name: `${updated} 삭제` });
    await deleteButton.click();
    await freshMain.getByRole('button', { name: '삭제 취소' }).click();
    await freshMain.getByRole('heading', { name: updated }).waitFor();
    await deleteButton.click();
    await Promise.all([
      freshPage.waitForResponse((response) => response.request().method() === 'DELETE'
        && new URL(response.url()).pathname === '/rest/v1/interest_issues' && response.ok()),
      freshMain.getByRole('button', { name: '삭제 확인' }).click(),
    ]);
    await freshMain.getByText('이슈를 삭제했어요.').waitFor();
    await freshMain.getByText('저장한 이슈가 없어요. 첫 이슈를 추가해 보세요.').waitFor();
    await freshPage.reload();
    await freshMain.getByText('저장한 이슈가 없어요. 첫 이슈를 추가해 보세요.').waitFor();

    step('write failure preserves draft; retry requires re-read');
    const issuesUrl = `${supabaseUrl}/rest/v1/interest_issues*`;
    let fault = 'reject-write';
    await freshPage.route(issuesUrl, (route) => {
      const method = route.request().method();
      if ((fault === 'reject-write' && method === 'POST') || (fault === 'reject-read' && method === 'GET')) {
        return route.fulfill({ status: 400, json: { code: 'SMOKE_FAULT', message: 'Synthetic failure' } });
      }
      return route.continue();
    });
    const freshTitle = freshMain.getByLabel('제목', { exact: true });
    const freshAdd = freshMain.getByRole('button', { name: '이슈 추가', exact: true });
    const retry = freshMain.getByRole('button', { name: '다시 읽기' });
    const retryTitle = 'Check confirmed save only once';
    await freshTitle.fill(retryTitle);
    await freshAdd.click();
    await freshMain.getByRole('alert').filter({ hasText: '변경 결과를 확인하지 못했어요.' }).waitFor();
    assert.equal(await freshTitle.inputValue(), retryTitle);
    assert.equal(await freshAdd.isEnabled(), false);
    assert.equal(await freshMain.getByText('이슈를 추가했어요.').count(), 0);
    fault = 'none';
    await retry.click();
    await freshMain.getByText('저장한 이슈가 없어요. 첫 이슈를 추가해 보세요.').waitFor();

    step('confirmed save survives failed refetch; retry does not repeat insert');
    fault = 'reject-read';
    await freshAdd.click();
    await freshMain.getByText('이슈를 추가했어요.').waitFor();
    await freshMain.getByRole('alert').filter({ hasText: '관심 이슈를 불러오지 못했어요.' }).waitFor();
    assert.equal(await freshTitle.inputValue(), '');
    fault = 'none';
    await retry.click();
    const savedOnce = freshMain.getByRole('heading', { name: retryTitle });
    await savedOnce.waitFor();
    assert.equal(await savedOnce.count(), 1);

    step('cross-tab session switch cancels late list; clears old draft');
    const control = await context.newPage();
    control.setDefaultTimeout(6000);
    await control.goto(url);
    const controlMain = control.locator('main');
    await controlMain.getByRole('heading', { name: retryTitle }).waitFor();
    await main.getByRole('button', { name: `${updated} 수정` }).click();
    await titleInput.fill('A unsaved draft');
    const held = Promise.withResolvers();
    const finished = Promise.withResolvers();
    await page.route(issuesUrl, async (route) => {
      try {
        const response = await route.fetch();
        await held.promise;
        await route.fulfill({ response });
      } catch { /* Aborted when the account subtree is replaced. */ }
      finally { finished.resolve(); }
    }, { times: 1 });
    await setBrowserSession(control, await signIn(client(), accountB));
    await main.getByText('관심 이슈를 불러오는 중이에요.').waitFor();
    assert.equal(await main.getByRole('heading', { name: updated }).count(), 0);
    assert.equal(await titleInput.inputValue(), '');
    await setBrowserSession(control, await signIn(client(), accountA));
    await main.getByRole('heading', { name: retryTitle }).waitFor();
    held.resolve();
    await Promise.race([finished.promise, new Promise((_, reject) => {
      const timeout = setTimeout(() => reject(new Error('Held request did not settle')), 6000);
      timeout.unref();
    })]);
    assert.equal(await bTitle.count(), 0);

    step('cross-tab logout removes private content while the route stays mounted');
    await setBrowserSession(control, await signIn(client(), accountB));
    await bTitle.waitFor();
    await control.getByRole('button', { name: '로그아웃', exact: true }).click();
    await login.waitFor();
    assert.equal(await bTitle.count(), 0);
    assert.equal(await titleInput.count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('kome.interest-issues.v1')), legacy);

    step('mobile layout and page exceptions');
    await freshPage.setViewportSize({ width: 390, height: 844 });
    const formBox = await freshMain.getByRole('region', { name: '새 이슈 추가' }).boundingBox();
    const listBox = await freshMain.getByRole('region', { name: '저장한 이슈' }).boundingBox();
    assert.ok(formBox && listBox && listBox.y >= formBox.y + formBox.height);
    assert.ok(await freshPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.deepEqual(pageErrors, []);
  } finally {
    try { await browser?.close(); } finally { await vite.close(); }
  }
}
