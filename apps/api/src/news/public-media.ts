import { lookup } from 'node:dns';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { Agent, fetch } from 'undici';
import { load } from 'cheerio';
import { normalize, publicUrl } from './content';

export function isPublicAddress(address: string) {
  if (!isIP(address)) return false;
  const ip = ipaddr.process(address);
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || ip.match(ipaddr.parse('2000::') as ipaddr.IPv6, 3));
}

// Validate the address used by the socket, including on a fresh DNS resolution.
const dispatcher = new Agent({ connections: 3, connect: {
  lookup(host, options, callback) {
    lookup(host, { all: true, family: options.family }, (error, results) => {
      if (error || !results.length || results.some(r => !isPublicAddress(r.address))) {
        callback(error ?? new Error('Non-public address'), '', 0);
      } else if (options.all) callback(null, results);
      else callback(null, results[0].address, results[0].family);
    });
  },
} });

export function safeTarget(raw: string) {
  const url = new URL(publicUrl(raw));
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (url.port || raw.length > 4096 || (isIP(host) && !isPublicAddress(host))) throw new Error('Invalid target');
  return url;
}

export async function publicMedia(raw: string, type: 'image' | 'article' | 'json' | 'rss', deadline: AbortSignal) {
  const limit = type === 'image' ? 8_388_608 : 2_000_000;
  const signal = AbortSignal.any([deadline, AbortSignal.timeout(5500)]);
  let target = safeTarget(raw);
  for (let hop = 0; hop <= 3; hop++) {
    const response = await fetch(target, { dispatcher, signal, redirect: 'manual', headers: { 'User-Agent': 'NewsroomPreview/1.0' } });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      target = safeTarget(new URL(location, target).href);
      continue;
    }
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
    const blocked = /noimageindex|nosnippet|noai|noindex|max-snippet:\s*0/i.test(response.headers.get('x-robots-tag') ?? '');
    if (!response.ok || !response.body || blocked || Number(response.headers.get('content-length')) > limit
      || (type === 'image' && !/^image\/(jpeg|png|webp)$/.test(mime))
      || (type === 'article' && mime !== 'text/html')) {
      await response.body?.cancel();
      throw new Error('Unavailable resource');
    }
    let bytes = 0;
    const chunks: Uint8Array[] = [];
    for await (const chunk of response.body) {
      bytes += chunk.byteLength;
      if (bytes > limit) throw new Error('Resource too large');
      chunks.push(chunk);
    }
    return { data: Buffer.concat(chunks), url: target.href };
  }
  throw new Error('Too many redirects');
}

export function metadata(html: string, url: string, title: string) {
  const $ = load(html);
  const robots = $('meta[name="robots" i]').map((_, el) => $(el).attr('content')).get().join(',');
  const meta = (key: string) => $('meta[property="' + key + '"],meta[name="' + key + '"]').first().attr('content')?.trim();
  const none = { imageUrl: '', excerpt: '' };
  if (/noindex|nosnippet|noai|max-snippet:\s*0/i.test(robots) || /"isAccessibleForFree"\s*:\s*"?false/i.test(html)
    || new URL(url).hostname === 'news.google.com') return none;
  const raw = meta('og:image:secure_url') || meta('og:image') || meta('twitter:image') || $('article img').first().attr('src');
  let imageUrl = '';
  if (raw && !/noimageindex|max-image-preview:\s*none/i.test(robots)) {
    try { imageUrl = safeTarget(new URL(raw, url).href).href; } catch { /* Skip invalid metadata. */ }
  }
  const description = meta('og:description') || meta('description') || $('article p').first().text().trim();
  const max = Number(robots.match(/max-snippet:\s*(\d+)/i)?.[1] ?? 1000);
  const excerpt = description.slice(0, Math.min(1000, max));
  return { imageUrl, excerpt: excerpt.length >= 40 && normalize(excerpt) !== normalize(title) ? excerpt : '' };
}

export async function article(url: string, title: string, signal: AbortSignal) {
  try {
    const page = await publicMedia(url, 'article', signal);
    return metadata(page.data.toString(), page.url, title);
  } catch { return { imageUrl: '', excerpt: '' }; }
}
