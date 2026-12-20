import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalUrl, hostMatches, matchesTerms, normalize, parseRss, parseTelegram, parseTrends, rssEntries, similarity } from './content';

test('normalizes Persian variants without turning Iran into a match for unrelated words', () => {
  assert.equal(normalize('كِي ۱۲٣ نرخ‌ارز'), 'کی 123 نرخ ارز');
  assert.equal(matchesTerms('IRANIAN exports via Hormuz', ['Iranians', 'Iranian', 'تهران']), true);
  assert.equal(matchesTerms('Tehran, ایران', ['tehran', 'ایران']), true);
  assert.equal(matchesTerms('Tirana and Tirana’s port', ['Iran']), false);
  assert.equal(matchesTerms('نرخ‌ارز تهران', ['نرخ ارز']), true);
});

test('normalizes publisher URLs and preserves publisher boundaries', () => {
  assert.equal(canonicalUrl('https://www.tasnimnews.ir/fa/post/?utm_source=rss&id=12#top'), 'https://tasnimnews.com/fa/post?id=12');
  assert.equal(hostMatches('https://www.reuters.com', 'https://reuters.com'), true);
  assert.equal(hostMatches('https://reuters.com.example.org', 'https://reuters.com'), false);
});

test('preserves RSS text, source links, metadata and original breaking classification', () => {
  const xml = '<rss><channel><item><title>فوری: خبر تازه</title><link>https://example.com/a</link><description><![CDATA[<p>متن نمونه</p><a href="https://example.com/source">متن اصلی</a><script>hidden</script>]]></description><pubDate>Sun, 20 Dec 2026 07:00:00 GMT</pubDate><category>اقتصادی</category></item></channel></rss>';
  const [item] = parseRss(xml);
  assert.equal(item.breaking, true);
  assert.equal(item.access, 'EXCERPT');
  assert.deepEqual(item.attributedUrls, ['https://example.com/source']);
  assert.ok(!item.summary.includes('hidden'));
  assert.equal(item.publishedAt?.toISOString(), '2026-12-20T07:00:00.000Z');
  assert.throws(() => rssEntries('<html></html>'));
  assert.throws(() => rssEntries('<!DOCTYPE a [<!ENTITY do "content">]><rss/>'));
});

test('Google News records attribution separately and supplies headline-only content', () => {
  const [item] = parseRss('<rss><channel><item><title>Iran reacts - Reuters</title><link>https://news.google.com/a</link><source url="https://www.reuters.com">Reuters</source><description>Aggregator markup</description></item></channel></rss>', true);
  assert.equal(item.title, 'Iran reacts');
  assert.equal(item.publisher, 'Reuters');
  assert.equal(item.publisherUrl, 'https://www.reuters.com/');
  assert.equal(item.access, 'HEADLINE');
  assert.equal(item.summary, '');
});

test('Telegram extracts a public message, forward and usable timestamp', () => {
  const body = '<div class="tgme_widget_message" data-post="test/123"><time class="message_video_duration">0:25</time><div class="tgme_widget_message_forwarded_from"><a href="https://t.me/source/10">منبع اول</a></div><div class="tgme_widget_message_text">خبر <b>اقتصادی</b><br>خط دوم</div><time datetime="2026-12-20T07:00:00Z"></time></div>';
  const [message] = parseTelegram(body, 'TEST');
  assert.equal(message.externalId, 'test/123');
  assert.equal(message.forwardUrl, 'https://t.me/source/10');
  assert.equal(message.text, 'خبر اقتصادی\nخط دوم');
  assert.equal(message.publishedAt?.toISOString(), '2026-12-20T07:00:00.000Z');
  assert.deepEqual(parseTelegram(body, 'other'), []);
});

test('retains approximate Trends volume and keeps evidence scoring bounded', () => {
  const [trend] = parseTrends('<rss xmlns:ht="urn:test"><channel><item><title>Hormuz</title><ht:approx_traffic>1000+</ht:approx_traffic><link>https://trends.google.com</link><pubDate>Sun, 20 Dec 2026 07:00:00 GMT</pubDate></item></channel></rss>');
  assert.equal(trend.volume, '1000+');
  assert.ok(similarity('افزایش عرضه ارز در بازار تجاری', 'عرضه ارز در بازار تجاری افزایش یافت').score > .5);
  assert.equal(similarity('a short phrase', 'واژگان دیگری نمونه').score, 0);
});
