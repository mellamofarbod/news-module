import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import type { Report } from '../../../../packages/shared/src';
import { attributedText, writingRules } from './ai';
import { metadata, safeTarget, isPublicAddress } from './public-media';
import { preparePhoto, searchTerms } from './photo-references';

test('credits publishers only once and keeps source indices outside the article', () => {
  const output = attributedText({
    headline: 'به گزارش ایرنا، رشد قیمت [۱]', lead: 'به نقل از ایرنا و ایسنا، نرخ ۳ درصد است. [2]',
    body: 'بازار تغییر کرد [1، ۲].\n\nمنابع: [1] example', citations: [],
  }, ['ایرنا', 'ایسنا', 'ایرنا']);
  assert.deepEqual(output, { headline: 'رشد قیمت', lead: 'به نقل از ایرنا و ایسنا، نرخ ۳ درصد است.',
    body: 'بازار تغییر کرد.', citations: [1, 2, 3] });
  assert.match(writingRules.quick, /short/);
  assert.match(writingRules.detailed, /chronology/);
});

test('public media rejects private, mapped, local and credentialed destinations', () => {
  for (const url of ['http://127.1', 'http://0x7f000001', 'http://[::1]', 'http://[::ffff:192.168.2.1]',
    'http://169.254.169.254', 'https://example.com:444/', 'file:///secret', 'https://user@example.com']) {
    assert.throws(() => safeTarget(url));
  }
  for (const address of ['10.0.0.1', '192.168.0.2', '100.64.0.1', 'fe80::2', 'fc00::1']) assert.equal(isPublicAddress(address), false);
  assert.equal(isPublicAddress('8.8.8.8'), true);
});

test('public metadata resolves relative photos and respects restricted excerpts', () => {
  const text = 'An article excerpt containing a reported public statement.';
  const html = '<meta property="og:image" content="/photo.jpg"><meta name="description" content="' + text + '">';
  assert.deepEqual(metadata(html, 'https://example.org/news', 'Title'), { imageUrl: 'https://example.org/photo.jpg', excerpt: text });
  assert.equal(metadata(html + '<meta name="robots" content="nosnippet">', 'https://example.org', 'Title').excerpt, '');
  assert.equal(metadata(html, 'https://example.org/', text).excerpt, '');
  assert.equal(searchTerms([{ title: text, via: 'ثبت دستی', source: { kind: 'LOCAL' } } as Report]), '');
  assert.equal(searchTerms([{ title: 'Central bank raises foreign reserves', source: { kind: 'LOCAL' } } as Report]), 'central bank raises foreign reserves');
});

test('reference files must decode as usable photographs and are resized without EXIF', async () => {
  const photo = (width: number) => sharp({ create: { width, height: 700, channels: 3, background: 'red' } }).png().toBuffer();
  await assert.rejects(preparePhoto(Buffer.from('<svg/>')));
  await assert.rejects(preparePhoto(await photo(75)));
  const result = await preparePhoto(await photo(1600));
  const info = await sharp(result.data).metadata();
  assert.equal(info.width, 1280);
  assert.equal(info.format, 'jpeg');
  assert.equal(info.exif, undefined);
});
