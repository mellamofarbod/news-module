import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const prefix = '/api/v1/news';
const demoReport = 'demo-report-1';

test('reads and bookmarks a report, keeps state and inspects the event', async ({ page, request }) => {
  await request.patch(prefix + '/reports/' + demoReport, { data: { read: false, bookmarked: false } });
  await page.goto('/news?report=' + demoReport);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('navigation', { name: 'بخش‌های اتاق خبر' }).getByRole('button')).toHaveCount(9);
  const article = page.getByRole('tabpanel');
  await expect(article.getByRole('heading', { name: 'بانک مرکزی بسته تازه سیاست ارزی را اعلام کرد' })).toBeVisible();
  await page.getByRole('button', { name: 'نشان‌کردن مطلب', exact: true }).last().click();
  await expect(page.getByRole('button', { name: 'حذف نشان مطلب', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'حذف نشان مطلب', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'ریشه‌یابی' }).click();
  await expect(page.getByText('نخستین انتشار مشاهده‌شده')).toBeVisible();
  await page.getByRole('button', { name: 'شبکه', exact: true }).click();
  await expect(page.getByLabel('شبکه ارتباط گزارش‌ها')).toBeVisible();
  await page.getByRole('tab', { name: 'مقایسه', exact: true }).click();
  await expect(page.getByLabel('گزارش اول')).toBeVisible();
  await page.getByRole('tab', { name: 'تاریخچه' }).click();
  await expect(page.getByText('بانک مرکزی از انتشار جزئیات سیاست ارزی خبر داد')).toBeVisible();
  await request.patch(prefix + '/reports/' + demoReport, { data: { bookmarked: false } });
});
test('international scope excludes related spellings and the wire excludes manual reports', async ({ request }) => {
  const add = async (title: string, sourceId?: string) => {
    const response = await request.post(prefix + '/reports', {
      data: { title, sourceId, text: 'Report summary', url: 'https://example.test/check/' + encodeURIComponent(title) },
    });
    expect(response.ok()).toBeTruthy();
    return (await response.json()).id;
  };
  const excluded = await add('Wirecheck Iranian industries and Tirana', 'bloomberg');
  const included = await add('Wirecheck TEHRAN, new report', 'bloomberg');
  const manual = await add('Wirecheck manual');
  const wire = await (await request.get(prefix + '/reports?q=Wirecheck')).json();
  expect(wire.items.map((r: { id: string }) => r.id)).toEqual([included]);
  expect((await request.get(prefix + '/reports/' + excluded)).ok()).toBeTruthy();
  const manualList = await (await request.get(prefix + '/reports?source=manual&q=Wirecheck')).json();
  expect(manualList.items[0].id).toBe(manual);
  const unread = await (await request.get(prefix + '/reports?flag=unread&source=bloomberg')).json();
  const sources = await (await request.get(prefix + '/sources')).json();
  expect(sources.find((s: { id: string }) => s.id === 'bloomberg').activity.unread).toBe(unread.total);
});

test('adding a channel message while minimized keeps the text without calling AI', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', req => { if (req.url().includes('/drafts/generate')) calls.push(req.url()); });
  await page.goto('/news?report=' + demoReport);
  await page.getByRole('button', { name: 'ایجاد خبر از این مطلب' }).click();
  await page.getByLabel('تیتر', { exact: true }).fill('عنوان آزمایشی');
  await page.getByRole('button', { name: 'کوچک‌سازی' }).click();
  await page.getByRole('button', { name: 'اکوایران', exact: true }).click();
  await page.locator('.channel-message').first().getByRole('button', { name: 'ایجاد خبر' }).click();
  await expect(page.locator('.material-item')).toHaveCount(2);
  await expect(page.getByLabel('تیتر', { exact: true })).toHaveValue('عنوان آزمایشی');
  expect(calls).toEqual([]);
});

test('registries, world feeds and Intel remain usable at laptop width', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/news?view=world');
  await expect(page.getByRole('heading', { name: 'سرخط جهان' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'جستجوهای داغ' })).toBeVisible();
  await expect(page.getByText('بازار ارز', { exact: true })).toBeVisible();
  await page.getByLabel('منطقه Google Trends').selectOption('US');
  await expect(page.getByText('Strait of Hormuz', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ابزارهای بیشتر' }).click();
  await page.getByRole('button', { name: 'رصد هوشمند', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'پوشش رسانه‌ای' })).toBeVisible();
  await page.getByRole('button', { name: 'مدیریت منابع' }).click();
  await expect(page.locator('.source-directory').getByText('اکوایران', { exact: true })).toBeVisible();
  await expect(page.getByText('باشگاه روزنامه‌نگاران ایران', { exact: true })).toBeVisible();
});

test('watches alert once and drafts work with a configured compatible endpoint', async ({ page, request }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const suffix = String(Date.now());
  const watchResponse = await request.post(prefix + '/watches', { data: { title: 'رصد آزمایشی ' + suffix, terms: [suffix], sourceIds: [] } });
  expect(watchResponse.ok()).toBeTruthy();
  const watch = await watchResponse.json();
  const input = { title: 'خبر آزمایشی ' + suffix, url: 'https://example.test/news/' + suffix, text: 'ثبت یک گزارش آزمایشی برای بررسی اعلان.' };
  const reportResponse = await request.post(prefix + '/reports', { data: input });
  expect(reportResponse.ok()).toBeTruthy();
  const item = await reportResponse.json();
  const repeated = await request.post(prefix + '/reports', { data: input });
  expect((await repeated.json()).id).toBe(item.id);
  const alerts = await (await request.get(prefix + '/alerts')).json();
  expect(alerts.filter((alert: { report: { id: string } }) => alert.report.id === item.id)).toHaveLength(1);
  await request.delete(prefix + '/watches/' + watch.id);

  await page.goto('/news?report=' + demoReport);
  await page.getByRole('button', { name: 'ایجاد خبر از این مطلب' }).click();
  await expect(page.getByRole('heading', { name: 'منابع انتخاب‌شده' })).toBeVisible();
  await page.getByRole('button', { name: 'تولید با هوش مصنوعی' }).click();
  await expect(page.getByLabel('تیتر', { exact: true })).toHaveValue('پیش‌نویس تحریریه');
  const editor = page.getByRole('textbox', { name: 'متن خبر', exact: true });
  const generatedParagraphs = ['بر اساس گزارش منبع، تغییرات اعلام شد. [1]', 'جزئیات در گزارش آمده است. [1]'];
  await expect(editor.locator('p')).toHaveText(generatedParagraphs);
  await editor.fill('متن بازبینی‌شده خبر [1]');
  await page.getByLabel('تیتر', { exact: true }).fill('تیتر بازبینی‌شده تحریریه');
  await page.getByRole('button', { name: 'پیش‌نمایش خبر' }).click();
  await expect(page.getByRole('dialog')).toContainText('تیتر بازبینی‌شده تحریریه');
  await expect(page.getByRole('dialog').locator('img')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'ذخیره ویرایش' }).click();
  await expect(page.getByText('پیش‌نویس ذخیره شد')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('تیتر', { exact: true })).toHaveValue('تیتر بازبینی‌شده تحریریه');
  await expect(editor).toHaveText('متن بازبینی‌شده خبر [1]');
  await page.getByRole('button', { name: 'تولید با هوش مصنوعی' }).click();
  await expect(editor.locator('p')).toHaveText(generatedParagraphs);
  expect(pageErrors).toEqual([]);
});

test('lead image generation, preview, persistence, failure, fallback and deletion', async ({ page, request }) => {
  const previous = await (await request.get(prefix + '/preferences')).json();
  await request.patch(prefix + '/preferences', { data: { imageModel: 'flare', imageRatio: 'wide', autoReference: true } });
  try {
    await page.goto('/news?report=' + demoReport);
    await page.getByRole('button', { name: 'ایجاد خبر از این مطلب' }).click();
    const choice = page.getByLabel('تولید تصویر اصلی', { exact: true });
    await expect(choice).not.toBeChecked();
    await choice.check();
    await page.getByRole('button', { name: 'تولید با هوش مصنوعی' }).click();
    await expect(page.getByText('در حال تولید تصویر…')).toBeVisible();
    const title = page.getByLabel('تیتر', { exact: true });
    await title.fill('تیتر تازه برای پیش‌نمایش');
    const path = prefix + '/drafts/' + new URL(page.url()).searchParams.get('draft') + '/image';
    const status = async () => (await request.get(path)).json();
    const picture = page.locator('.image-panel img');
    await expect(picture).toHaveJSProperty('naturalWidth', 1);
    const first = await status();
    expect(first.provenance.method).toBe('reference');
    expect(first.provenance.reference.origin).toBe('selected');
    expect(first.model).toBe('flare');
    expect(first.prompt).toContain('editorial still life');
    await expect(title).toHaveValue('تیتر تازه برای پیش‌نمایش');
    await page.getByLabel('زیرنویس تصویر').fill('نمایی از بازار');
    await page.getByLabel('متن جایگزین').fill('بازار ارز');
    await page.getByRole('button', { name: 'پیش‌نمایش خبر' }).click();
    const preview = page.getByRole('dialog');
    await expect(preview.getByRole('heading', { name: 'تیتر تازه برای پیش‌نمایش' })).toBeVisible();
    await expect(preview.getByRole('img', { name: 'بازار ارز' })).toBeVisible();
    await expect(preview.locator('figcaption')).toHaveText('نمایی از بازار');
    await expect(preview).not.toContainText('تصویرسازی با هوش مصنوعی');
    await expect(preview.locator('footer a')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'ذخیره ویرایش' }).click();
    await expect(page.getByText('پیش‌نویس ذخیره شد')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('زیرنویس تصویر')).toHaveValue('نمایی از بازار');
    await expect(picture).toHaveAttribute('alt', 'بازار ارز');
    await page.getByRole('button', { name: 'تولید دوباره' }).click();
    await page.getByLabel('شرح تصویر به انگلیسی').fill('fail');
    await page.getByRole('button', { name: 'شروع تولید' }).click();
    await expect(page.getByRole('alert')).toContainText('تولید تصویر ممکن نشد');
    await expect(picture).toHaveAttribute('src', path + '/' + first.revision);
    await page.getByRole('button', { name: 'تلاش دوباره' }).click();
    await page.getByLabel('شرح تصویر به انگلیسی').fill('fallback');
    await page.getByRole('button', { name: 'شروع تولید' }).click();
    await expect.poll(async () => (await status()).model).toBe('sunburst');
    await expect(picture).not.toHaveAttribute('src', path + '/' + first.revision);
    await page.getByRole('button', { name: 'حذف تصویر' }).click();
    await preview.getByRole('button', { name: 'حذف', exact: true }).click();
    await expect(picture).toHaveCount(0);
    await expect(title).toHaveValue('تیتر تازه برای پیش‌نمایش');
    expect((await request.post(path, { data: { prompt: 'slow' } })).ok()).toBeTruthy();
    expect((await request.post(path, { data: {} })).status()).toBe(409);
    await request.delete(path);
    await new Promise(resolve => setTimeout(resolve, 1900));
    expect((await status()).status).toBe('empty');
    await page.goto('/settings');
    await page.getByLabel('مدل تصویر').selectOption('sunburst');
    await page.getByLabel('نسبت نمایش').selectOption('square');
    await expect.poll(async () => (await (await request.get(prefix + '/preferences')).json()).imageRatio).toBe('square');
    await page.reload();
    await expect(page.getByLabel('مدل تصویر')).toHaveValue('sunburst');
    await expect(page.getByLabel('نسبت نمایش')).toHaveValue('square');
  } finally {
    await request.patch(prefix + '/preferences', { data: { imageModel: previous.imageModel, imageRatio: previous.imageRatio, autoReference: previous.autoReference } });
  }
});

test('keyboard shortcuts and responsive navigation preserve access to the reader', async ({ page, request }) => {
  const previous = await (await request.get(prefix + '/preferences')).json();
  await request.patch(prefix + '/preferences', { data: { feedWidth: 372, navCollapsed: false } });
  try {
    await page.goto('/news?report=' + demoReport);
    const separator = page.getByRole('separator', { name: 'عرض فهرست خبر' });
    await expect(separator).toHaveAttribute('aria-valuenow', '372');
    await separator.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(separator).toHaveAttribute('aria-valuenow', '388');
    await page.keyboard.press('f');
    await expect(page.getByRole('region', { name: 'فهرست مطالب' })).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('region', { name: 'فهرست مطالب' })).toBeVisible();
    await page.keyboard.press('/');
    await expect(page.getByRole('textbox', { name: 'جستجو در مطالب' })).toBeFocused();

    await page.setViewportSize({ width: 420, height: 820 });
    await page.getByRole('button', { name: 'منوی میز خبر' }).click();
    await page.getByRole('button', { name: 'ابزارهای بیشتر' }).click();
    await page.getByRole('button', { name: 'نمای جهان', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'نمای جهان' })).toBeVisible();
  } finally {
    await request.patch(prefix + '/preferences', { data: { feedWidth: previous.feedWidth, navCollapsed: previous.navCollapsed } });
  }
});

test('source navigation, filtered coverage and Telegram timeline', async ({ page, request }) => {
  await page.goto('/news');
  await expect(page.locator('.wire-source')).toHaveCount(9);
  await page.getByRole('button', { name: 'Reuters', exact: true }).click();
  await expect(page.locator('.feed-item')).toHaveCount(1);
  await page.getByRole('button', { name: 'گروه‌بندی', exact: true }).click();
  await expect(page.locator('.event-list-item')).toHaveCount(1);
  await expect(page.locator('.event-list-item')).toContainText('۱ مطلب');
  await page.getByRole('button', { name: 'اکوایران', exact: true }).click();
  await expect(page.locator('.channel-message')).toHaveCount(1);
  await expect(page.locator('.wire-title')).toContainText('ecoiran_webtv');
  await page.getByRole('button', { name: 'انتخاب پیام' }).click();
  await page.getByRole('button', { name: 'ایرنا', exact: true }).click();
  await page.locator('.pick-item').first().click();
  await page.locator('.selection-bar button').first().click();
  await expect(page.locator('.material-item')).toHaveCount(2);
  const suggestions = await (await request.get(prefix + '/suggestions?ids=demo-report-1')).json();
  expect(suggestions.some((s: { report: { id: string } }) => s.report.id === 'demo-report-2')).toBeTruthy();
  expect(suggestions.length).toBeLessThanOrEqual(5);
});

test('manual writing, minimization, suggestions and archive', async ({ page }) => {
  const headline = 'نگارش دستی ' + Date.now();
  await page.goto('/news?source=irna&report=' + demoReport);
  await page.getByRole('button', { name: 'ایجاد خبر از این مطلب' }).click();
  await expect(page.locator('.material-item')).toHaveCount(1);
  await page.locator('.suggestions button').first().click();
  await expect(page.locator('.material-item')).toHaveCount(2);
  await page.getByLabel('تیتر', { exact: true }).fill(headline);
  await page.getByRole('textbox', { name: 'متن خبر', exact: true }).fill('متن خبر آزمایشی');
  await page.getByRole('button', { name: 'کوچک‌سازی' }).click();
  await expect(page.locator('.wire-source.active')).toHaveText(/ایرنا/);
  await page.locator('.resume-maker').click();
  await expect(page.getByLabel('تیتر', { exact: true })).toHaveValue(headline);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'ادامه ویرایش' }).click();
  await page.getByRole('button', { name: 'ذخیره خبر', exact: true }).click();
  await expect(page.getByText('پیش‌نویس ذخیره شد')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'اخبار تولیدشده' }).click();
  await page.getByLabel('جستجو در اخبار تولیدشده').fill(headline);
  await expect(page.locator('.archive-title')).toHaveCount(1);
  await page.getByRole('button', { name: 'پیش‌نمایش خبر' }).click();
  await expect(page.locator('.article-preview')).toContainText('متن خبر آزمایشی');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'حذف خبر' }).click();
  await page.getByRole('button', { name: 'حذف', exact: true }).click();
  await expect(page.locator('.archive-title')).toHaveCount(0);
});

test('attributed retelling keeps evidence in the editor and removes it from the published copy', async ({ page, request }) => {
  await page.goto('/news?report=' + demoReport);
  await page.getByRole('button', { name: 'ایجاد خبر از این مطلب' }).click();
  await page.locator('.suggestions button').filter({ hasText: 'ایسنا' }).first().click();
  await page.getByRole('button', { name: 'به نقل از', exact: true }).click();
  await page.getByRole('button', { name: 'تولید با هوش مصنوعی' }).click();
  await expect(page.getByRole('textbox', { name: 'لید', exact: true })).toHaveValue('به نقل از ایرنا و ایسنا، خلاصه گزارش منبع');
  await expect(page.locator('.maker-writing .draft-citations a')).toHaveCount(2);
  await page.getByRole('button', { name: 'پیش‌نمایش خبر' }).click();
  await expect(page.locator('.article-preview footer')).toHaveCount(0);
  await expect(page.locator('.article-preview')).not.toContainText('[1]');
  await page.keyboard.press('Escape');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'کپی متن' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'دریافت متن' }).click();
  const text = await readFile(await (await download).path(), 'utf8');
  expect(text).toContain('به نقل از ایرنا و ایسنا،');
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n').trim()).toBe(text.trim());
  expect(text).not.toMatch(/https?:|\[\d+\]/);
  await page.getByRole('button', { name: 'ذخیره ویرایش' }).click();
  await expect.poll(async () => {
    const id = new URL(page.url()).searchParams.get('draft');
    const result = await (await request.get(prefix + '/drafts/' + id)).json();
    return result.versions.map((v: { content: { writingMode: string } }) => v.content.writingMode);
  }).toEqual(['attributed', 'attributed']);
  await page.reload();
  await expect(page.getByRole('button', { name: 'به نقل از', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('headline-only sources need text, pasted copy enables retelling, and mode selection persists', async ({ request }) => {
  const related = await (await request.get(prefix + '/photo-references?ids=demo-report-2')).json();
  expect(related[0]).toMatchObject({ origin: 'related', publisher: 'ایرنا' });
  const item = await (await request.post(prefix + '/reports', { data: {
    title: 'متن کامل لازم است', url: 'https://example.test/headline-only',
  } })).json();
  const data = { sourceIds: [item.id], writingMode: 'attributed', tone: 'plain', length: 'medium' };
  const path = prefix + '/drafts/generate';
  expect((await request.post(path, { data })).status()).toBe(400);
  for (const writingMode of ['quick', 'detailed', 'attributed']) {
    const response = await request.post(path, { data: { ...data, writingMode, excerpts: [{ id: item.id, text: 'متن منبع برای بازنویسی در اختیار نگارنده است.' }] } });
    expect((await response.json()).writingMode).toBe(writingMode);
  }
});

test('manual photo selection, model override and provider text fallback', async ({ page, request }) => {
  await page.goto('/news?report=' + demoReport);
  await page.getByRole('button', { name: 'ایجاد خبر از این مطلب' }).click();
  await page.getByLabel('تولید تصویر اصلی', { exact: true }).check();
  await page.getByLabel('مدل تصویر').selectOption('sunburst');
  const file = page.getByLabel('انتخاب فایل عکس مرجع');
  await file.setInputFiles({ name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('bad file') });
  await expect(page.locator('.photo-controls .error-text')).toBeVisible();
  await file.setInputFiles('apps/web/public/demo-tehran.jpg');
  await expect(page.locator('.photo-sample')).toContainText('بارگذاری دستی');
  await page.getByRole('button', { name: 'تولید با هوش مصنوعی' }).click();
  await expect(page.locator('.image-panel img')).toBeVisible();
  const path = prefix + '/drafts/' + new URL(page.url()).searchParams.get('draft') + '/image';
  const status = async () => (await request.get(path)).json();
  expect(await status()).toMatchObject({ model: 'sunburst', provenance: { method: 'reference', reference: { origin: 'upload' } } });
  const references = await (await request.get(prefix + '/photo-references?ids=' + demoReport)).json();
  await request.post(path, { data: { prompt: 'reject-reference', referenceId: references[0].id, imageModel: 'flare' } });
  await expect.poll(async () => (await status()).provenance.method).toBe('fallback');
  expect((await status()).model).toBe('flare');
});
