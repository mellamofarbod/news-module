import { load } from 'cheerio';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

const stop = new Set('this that about with from after news said have were will their for the and has are into over های برای این آن در از به با که شد است کرد خود یک را ها شده می کند شود خبر گزارش ایران'.split(' '));
const viewMultipliers: Record<string, number> = { k: 1_000, m: 1_000_000 };
export const normalize = (value: string) => value.normalize('NFKC').toLowerCase()
  .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15))
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[\u200c\u200d]/g, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export const matchesTerms = (text: string, terms: string[]) => {
  const haystack = ' ' + normalize(text) + ' ';
  return terms.some(term => normalize(term) && haystack.includes(' ' + normalize(term) + ' '));
};
export const tokens = (text: string) => new Set(normalize(text).split(' ').filter(word => word.length >= 3 && !stop.has(word)));
export function similarity(left: string, right: string) {
  const a = tokens(left), b = tokens(right);
  const shared = [...a].filter(word => b.has(word)).length;
  return { shared, score: shared / (a.size + b.size - shared || 1) };
}

export function publicUrl(value: unknown) {
  try {
    const url = new URL(String(value));
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    return url.href;
  } catch { return ''; }
}

export function canonicalUrl(value: string) {
  const url = new URL(value);
  url.hash = '';
  url.hostname = url.hostname.replace(/^www\./, '').replace(/^tasnimnews\.ir$/, 'tasnimnews.com');
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
  }
  url.pathname = url.pathname.replace(/\/$/, '') || '/';
  url.searchParams.sort();
  return url.toString();
}

export function hostMatches(url: string, site: string) {
  if (!url || !site) return false;
  const host = new URL(url).hostname.replace(/^www\./, '');
  const expected = new URL(site).hostname.replace(/^www\./, '');
  return host === expected || host.endsWith('.' + expected);
}

export function htmlText(html: string) {
  const $ = load(html, {}, false);
  $('script, style, noscript, iframe, svg, form').remove();
  $('br').replaceWith('\n');
  $('p,li,div,blockquote').append('\n\n');
  return $.root().text().replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

type Entry = Record<string, unknown>;
export interface CollectedReport {
  externalId: string; title: string; summary: string; text: string; url: string; imageUrl: string | null;
  media: string[]; publishedAt: Date | null; section: string[]; access: string; via: string; breaking: boolean;
  publisher: string; publisherUrl: string; forwardUrl: string | null; forwardLabel: string | null; attributedUrls: string[];
  engagementViews: number | null;
}
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : value == null ? [] : [value];
const obj = (value: unknown): Entry => value && typeof value === 'object' && !Array.isArray(value) ? value as Entry : {};
const str = (value: unknown): string => typeof value === 'string' || typeof value === 'number' ? String(value) : String(obj(value)['#text'] ?? '');
export const dateValue = (value: string) => { const d = new Date(value); return Number.isNaN(d.getTime()) ? null : d; };

export function rssEntries(body: string): Entry[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(body) || XMLValidator.validate(body) !== true) throw new Error('پاسخ خوراک XML معتبر نیست');
  const parsed = new XMLParser({ ignoreAttributes: false, parseTagValue: false, processEntities: true }).parse(body);
  const root = parsed.rss?.channel ?? parsed.feed;
  if (!root) throw new Error('ساختار RSS یا Atom پیدا نشد');
  return list(root.item ?? root.entry).map(obj);
}

function links(html: string, base: string) {
  const $ = load(html, {}, false);
  return [...new Set($('a[href]').toArray().map(element => {
    try { return publicUrl(new URL($(element).attr('href')!, base).href); } catch { return ''; }
  }).filter(Boolean))].slice(0, 20);
}

export function parseRss(body: string, google = false): CollectedReport[] {
  return rssEntries(body).flatMap(item => {
    const atomLink = list(item.link).map(obj).find(link => !link['@_rel'] || link['@_rel'] === 'alternate');
    const url = publicUrl(atomLink?.['@_href'] ?? str(item.link));
    const publisher = htmlText(str(item.source));
    let title = htmlText(str(item.title));
    if (google && publisher && title.endsWith(' - ' + publisher)) title = title.slice(0, -publisher.length - 3);
    if (!url || !title) return [];
    const description = google ? '' : str(item.description ?? item.summary);
    const full = google ? '' : str(item['content:encoded'] ?? item.content);
    const summary = htmlText(description).slice(0, 4000);
    const text = htmlText(full).slice(0, 50_000);
    const media = [
      ...list(item['media:content']).map(obj), ...list(item['media:thumbnail']).map(obj), ...list(item.enclosure).map(obj),
    ].map(entry => publicUrl(entry['@_url'])).filter(Boolean);
    const image = [...list(item['media:thumbnail']).map(obj), ...list(item['media:content']).map(obj), ...list(item.enclosure).map(obj)]
      .find(entry => String(entry['@_type'] ?? entry['@_medium'] ?? '').startsWith('image') || /\.(jpg|jpeg|webp|png)(\?|$)/i.test(str(entry['@_url'])));
    const descriptionImage = load(full || description, {}, false)('img[src]').first().attr('src');
    const section = list(item.category).map(category => htmlText(str(category) || str(obj(category)['@_term']))).filter(Boolean);
    return [{
      externalId: str(item.guid ?? item.id), title: title.slice(0, 500), summary, text, url,
      imageUrl: publicUrl(image?.['@_url'] ?? descriptionImage) || null, media, section,
      publishedAt: dateValue(str(item.pubDate ?? item.published ?? item.updated ?? item['dc:date'])),
      access: text ? 'TEXT' : summary ? 'EXCERPT' : 'HEADLINE', via: google ? 'Google News' : 'RSS',
      breaking: section.some(value => /^(فوری|breaking( news)?)$/i.test(value.trim())) || /^(خبر فوری|فوری|breaking( news)?)[\s:：|–-]/i.test(title),
      publisher, publisherUrl: publicUrl(obj(item.source)['@_url']),
      forwardUrl: null, forwardLabel: null, attributedUrls: google ? [] : links(full || description, url), engagementViews: null,
    }];
  });
}

export function parseTelegram(body: string, channel: string): CollectedReport[] {
  const $ = load(body);
  const messages = $('.tgme_widget_message[data-post]');
  if (!messages.length && !$('.tgme_channel_info, .tgme_channel_info_header').length) throw new Error('پیش‌نمایش کانال در دسترس نیست');
  return messages.toArray().flatMap(element => {
    const message = $(element);
    const post = message.attr('data-post') ?? '';
    const [owner, number] = post.split('/');
    if (owner?.toLowerCase() !== channel.toLowerCase() || !/^\d+$/.test(number ?? '')) return [];
    const node = message.find('.tgme_widget_message_text').first();
    const text = htmlText(node.html() ?? '').slice(0, 50_000);
    const forward = message.find('.tgme_widget_message_forwarded_from').first();
    const photo = message.find('.tgme_widget_message_photo_wrap, .tgme_widget_message_video_thumb')
      .first().attr('style')?.match(/url\(['"]?([^)'"]+)/i)?.[1];
    const imageUrl = publicUrl(photo) || null;
    const video = publicUrl(message.find('video[src]').first().attr('src'));
    const visibleViews = message.find('.tgme_widget_message_views').first().text().trim().match(/^([\d.]+)\s*([KM]?)$/i);
    const views = visibleViews ? Math.round(Number(visibleViews[1]) * (viewMultipliers[visibleViews[2].toLowerCase()] ?? 1)) : null;
    const url = 'https://t.me/' + post;
    return [{
      externalId: post.toLowerCase(), title: (text.split('\n').find(line => normalize(line).length >= 4) || text.trim() || 'پیام رسانه‌ای').slice(0, 220),
      summary: text.slice(0, 300), text, url, imageUrl, media: [imageUrl ?? '', video].filter(Boolean),
      publishedAt: dateValue(message.find('time[datetime]').attr('datetime') ?? ''), section: [],
      access: text ? 'TEXT' : 'HEADLINE', via: 'Telegram', breaking: /^(?:[🔴🚨]\s*)?(?:خبر )?فوری[\s:：|–-]/u.test(text),
      publisher: '', publisherUrl: '', forwardUrl: publicUrl(forward.find('a[href]').last().attr('href')) || null,
      forwardLabel: forward.text().trim().slice(0, 250) || null, attributedUrls: links(node.html() ?? '', url),
      engagementViews: views !== null && Number.isSafeInteger(views) && views <= 2_147_483_647 ? views : null,
    }];
  });
}

export function parseTrends(body: string) {
  return rssEntries(body).flatMap(item => {
    const term = str(item.title);
    const publishedAt = dateValue(str(item.pubDate));
    if (!term || !publishedAt) return [];
    return [{
      term, publishedAt, volume: str(item['ht:approx_traffic']), url: publicUrl(str(item.link)),
      related: list(item['ht:news_item']).map(obj).map(news => ({
        title: htmlText(str(news['ht:news_item_title'])), url: publicUrl(str(news['ht:news_item_url'])), source: str(news['ht:news_item_source']),
      })).filter(news => news.title && news.url),
    }];
  });
}
