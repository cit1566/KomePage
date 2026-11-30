import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

export async function browserSmoke({ url, key, png, owner, browserSignIn, readRow }) {
  const spec = process.env.DIARY_PLAYWRIGHT_MODULE ?? 'playwright';
  const { chromium } = await import(spec.startsWith('/') ? pathToFileURL(spec).href : spec);
  const env = { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key, VITE_DIARY_IMAGE_UPLOADS: 'true' };
  const vite = await createServer({ envDir: false, define: Object.fromEntries(Object.entries(env).map(([k, v]) => [`import.meta.env.${k}`, JSON.stringify(v)])),
    server: { host: '127.0.0.1', port: 0, hmr: false } });
  let browser;
  try {
    await vite.listen();
    const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
    browser = await chromium.launch({ executablePath: process.env.DIARY_CHROMIUM || undefined });
    console.log(`Chromium ${browser.version()}, actual app against local Supabase (uploads enabled only in this test)`);
    const pageErrors = [];
    const newPage = async () => {
      const context = await browser.newContext();
      await context.route('**/*', (route) => [origin, url].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
      context.on('weberror', ({ error }) => pageErrors.push(error.name));
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      return page;
    };
    const page = await newPage();
    await page.goto(`${origin}/diary/write_diary`);
    await page.getByRole('heading', { name: '로그인이 필요합니다' }).waitFor();
    const { access_token, refresh_token } = await browserSignIn();
    await page.evaluate(async (tokens) => {
      const { supabase } = await import('/src/libs/supabase/supabase.ts');
      const { error } = await supabase.auth.setSession(tokens);
      if (error) throw new Error('Unable to install real local GoTrue session');
    }, { access_token, refresh_token });

    const bucketPath = '/storage/v1/object/diary-images/';
    const writes = [];
    page.on('request', (request) => {
      if (request.method() !== 'POST') return;
      const target = new URL(request.url());
      if (target.origin === url && (target.pathname.startsWith(bucketPath) || target.pathname === '/rest/v1/diaries')) writes.push(target.pathname);
    });
    const title = `Browser diary image ${randomUUID()}`;
    await page.getByPlaceholder('제목을 입력하세요').fill(title);
    await page.getByPlaceholder('오늘의 이야기를 적어보세요...').fill('A synthetic diary in the local browser smoke test.');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '커버 이미지 추가' }).click();
    await (await chooser).setFiles({ name: 'diary-smoke.png', mimeType: 'image/png', buffer: png });
    await page.getByText('아직 업로드되지 않았어요. 일기를 저장할 때 업로드돼요.').waitFor();
    const preview = page.getByAltText('커버 이미지 미리보기');
    assert.deepEqual(await preview.evaluate(async (image) => { await image.decode(); return [image.naturalWidth, image.naturalHeight]; }), [1, 1]);
    assert.deepEqual(writes, [], 'File chooser must only preview before Save');
    const isSign = (response) => new URL(response.url()).pathname === '/functions/v1/diary-image' && response.request().method() === 'POST';
    const ownerSign = page.waitForResponse(isSign);
    await page.getByRole('button', { name: '발행하기', exact: true }).click();
    await page.getByRole('heading', { name: title }).waitFor();
    const id = new URL(page.url()).pathname.split('/').at(-1);
    const persisted = await readRow(owner.client, id);
    assert.equal(persisted.user_id, owner.user.id);
    assert.equal(persisted.status, 'published');
    assert.ok(persisted.img.startsWith(`storage://diary-images/${owner.user.id}/`));
    const path = persisted.img.slice('storage://diary-images/'.length);
    assert.deepEqual(writes, [`${bucketPath}${path}`, '/rest/v1/diaries']);
    const stored = await owner.client.storage.from('diary-images').download(path);
    assert.equal(stored.error, null, 'Browser-uploaded object readback failed');
    assert.deepEqual(Buffer.from(await stored.data.arrayBuffer()), png);
    console.log('PASS browser native chooser, decoded preview, upload-before-insert, exact DB pointer and object bytes');

    const visitor = await newPage();
    const visitorSign = visitor.waitForResponse(isSign);
    await visitor.goto(`${origin}/diary/${id}`);
    await visitor.getByRole('heading', { name: title }).waitFor();
    for (const [role, tab, responsePromise] of [['owner', page, ownerSign], ['fresh anonymous', visitor, visitorSign]]) {
      const response = await responsePromise;
      assert.equal(response.status(), 200, `${role} Edge signer status`);
      const { signedUrl } = await response.json();
      assert.ok(signedUrl.startsWith('/storage/v1/object/sign/'));
      const signed = new URL(signedUrl, url);
      assert.equal(signed.origin, url);
      assert.equal(signed.pathname, `/storage/v1/object/sign/diary-images/${path}`);
      const image = tab.getByAltText(title, { exact: true });
      await image.waitFor();
      assert.deepEqual(await image.evaluate(async (element) => { await element.decode(); return [element.naturalWidth, element.naturalHeight]; }), [1, 1]);
      console.log(`PASS ${role} browser decoded the signed 1×1 cover`);
    }
    assert.deepEqual(pageErrors, []);

  } finally {
    try { await browser?.close(); } finally { await vite.close(); }
  }
}
