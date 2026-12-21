import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import type { PhotoReference, Report } from '../../../../packages/shared/src';
import { parseRss, publicUrl, similarity, tokens } from './content';
import { mode } from './database';
import { NewsService } from './news.service';
import { article, publicMedia } from './public-media';

type Candidate = Pick<PhotoReference, 'publisher' | 'url' | 'imageUrl'> & { title: string };
type Cached = { info: PhotoReference; data: Buffer; expires: number; key: string };

export async function preparePhoto(bytes: Buffer) {
  const image = sharp(bytes, { limitInputPixels: 32_000_000, failOn: 'warning' });
  const { format, width, height, pages } = await image.metadata();
  if (!format || !['png', 'jpeg', 'webp'].includes(format) || !width || !height || (pages ?? 1) > 1
    || Math.min(width, height) < 200 || Math.max(width, height) < 360 || Math.max(width / height, height / width) > 4) {
    throw new Error('Invalid photo');
  }
  const data = await image.rotate().resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
  const thumbnail = 'data:image/jpeg;base64,' + (await sharp(data).resize(192, 120, { fit: 'inside' }).jpeg().toBuffer()).toString('base64');
  return { data, thumbnail };
}

function candidate(r: Report): Candidate {
  return { publisher: r.source.name, url: r.url, imageUrl: r.imageUrl, title: r.title };
}

// Only collected public headlines can supply query terms. Never use drafts, pasted text or manual entries.
export function searchTerms(reports: Report[]) {
  const report = reports.find(r => r.source.kind !== 'MANUAL' && r.via !== 'ثبت دستی' && !r.demo);
  return report ? [...tokens(report.title)].filter(t => /\p{L}/u.test(t)).slice(0, 8).join(' ') : '';
}

@Injectable()
export class PhotoReferences {
  private readonly cache = new Map<string, Cached>();
  private readonly pending = new Map<string, Promise<PhotoReference[]>>();
  constructor(private readonly news: NewsService) {}

  private async storePhoto(bytes: Buffer, origin: PhotoReference['origin'], source: Candidate, key: string) {
    const { data, thumbnail } = await preparePhoto(bytes);
    const id = randomUUID();
    const info = { id, thumbnail, origin, publisher: source.publisher, url: source.url, imageUrl: source.imageUrl };
    const item = { info, data, key, expires: Date.now() + 30 * 60_000 };
    while (this.cache.size >= 48) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(id, item);
    setTimeout(() => this.cache.delete(id), 30 * 60_000).unref();
    return item;
  }

  async upload(bytes?: Buffer) {
    try {
      if (!bytes?.length || bytes.length > 8_388_608) throw new Error();
      return (await this.storePhoto(bytes, 'upload', {
        title: '', publisher: 'بارگذاری دستی', url: null, imageUrl: null,
      }, '')).info;
    } catch { throw new BadRequestException('عکس JPG، PNG یا WebP با حداقل ابعاد ۳۶۰ در ۲۰۰ و حداکثر حجم ۸ مگابایت انتخاب کنید.'); }
  }

  private async search(reports: Report[], signal: AbortSignal): Promise<Candidate[]> {
    const terms = searchTerms(reports);
    if (!terms) return [];
    const feeds = await this.news.db.endpoint.findMany({
      where: { enabled: true, adapter: 'rss', source: { enabled: true } }, include: { source: true },
    });
    const query = new URLSearchParams({ mode: 'artlist', format: 'json', maxrecords: '15', query: terms.split(' ').slice(0, 4).join(' '), timespan: '7d' });
    const global = async (): Promise<Candidate[]> => {
      const result = await publicMedia('https://api.gdeltproject.org/api/v2/doc/doc?' + query, 'json', signal);
      const rows: { title: string; url: string; socialimage: string }[] = JSON.parse(result.data.toString()).articles;
      return rows.filter(r => publicUrl(r.url) && publicUrl(r.socialimage) && typeof r.title === 'string')
        .map(r => ({ title: r.title, publisher: new URL(r.url).hostname, url: r.url, imageUrl: r.socialimage }));
    };
    const english = !/[\u0600-\u06ff]/.test(terms);
    const sources = feeds.filter(f => english ? f.source.kind === 'INTERNATIONAL' : f.id.endsWith('-all'))
      .map(f => ({ url: f.url, publisher: f.source.name }));
    if (english) sources.push(
      { url: 'https://www.tehrantimes.com/rss', publisher: 'Tehran Times' },
      { url: 'https://www.aljazeera.com/xml/rss/all.xml', publisher: 'Al Jazeera' },
      { url: 'https://www.cnbc.com/id/100727362/device/rss/rss.html', publisher: 'CNBC' },
    );
    const local = sources.map(async f => {
      const result = await publicMedia(f.url, 'rss', signal);
      return parseRss(result.data.toString()).map(r => ({
        publisher: f.publisher, title: r.title, url: r.url, imageUrl: r.imageUrl,
      }));
    });
    const results = await Promise.allSettled([global(), ...local]);
    return results.flatMap(r => r.status === 'fulfilled' ? r.value : []).map(item => ({ item, ...similarity(terms, item.title) }))
      .filter(r => r.shared >= 2 && r.score >= .13).sort((a, b) => b.score - a.score).slice(0, 4).map(r => r.item);
  }

  async discover(ids: string[]) {
    const key = JSON.stringify(ids);
    const inFlight = this.pending.get(key);
    if (inFlight) return inFlight;
    const task = this.findCandidates(ids).finally(() => this.pending.delete(key));
    this.pending.set(key, task);
    return task;
  }

  private async findCandidates(ids: string[]) {
    const selected = await this.news.reports(ids);
    if (!selected.length) return [];
    const signal = AbortSignal.timeout(30_000);
    const found: PhotoReference[] = [];
    const seen = new Set<string>();
    const key = JSON.stringify(ids);
    const add = async (source: Candidate, origin: PhotoReference['origin']) => {
      const tryImage = async (imageUrl: string) => {
        if (seen.has(imageUrl) || /(?:^|[\/_.-])(logo|avatar|icon|placeholder|sprite|favicon|default)(?:[\/_.-]|$)/i.test(imageUrl)) return;
        seen.add(imageUrl);
        try {
          const bytes = mode === 'demo' && imageUrl === '/demo-tehran.jpg'
            ? await readFile(resolve(process.cwd(), '../web/public/demo-tehran.jpg'))
            : (await publicMedia(imageUrl, 'image', signal)).data;
          const digest = createHash('sha256').update(bytes).digest('hex');
          if (seen.has(digest)) return;
          seen.add(digest);
          return (await this.storePhoto(bytes, origin, { ...source, imageUrl }, key)).info;
        } catch { return; }
      };
      const direct = source.imageUrl && await tryImage(source.imageUrl);
      if (direct) return direct;
      if (mode === 'live' && source.url && !signal.aborted) {
        const page = await article(source.url, source.title, signal);
        if (page.imageUrl) return tryImage(page.imageUrl);
      }
    };
    const collect = async (items: Candidate[], origin: PhotoReference['origin']) => {
      for (let i = 0; i < items.length && found.length < 5 && !signal.aborted; i += 4) {
        const batch = await Promise.all(items.slice(i, i + 4).map(item => add(item, origin)));
        for (const item of batch) if (item && found.length < 5) found.push(item);
      }
    };
    await collect(selected.map(candidate), 'selected');
    if (found.length < 5 && !signal.aborted) {
      const related = await this.news.suggestions(ids);
      await collect(related.map(r => candidate(r.report)).filter(r => r.imageUrl || !found.length), 'related');
    }
    if (!found.length && mode === 'live' && !signal.aborted && (await this.news.preferences()).liveImageSearch) {
      await collect(await this.search(selected, signal), 'search');
    }
    return found;
  }

  async resolve(ids: string[], choice: string) {
    if (choice === 'none') return;
    const id = choice === 'auto' ? (await this.discover(ids))[0]?.id : choice;
    if (!id) return;
    const item = this.cache.get(id);
    if (!item || item.expires < Date.now() || (item.key && item.key !== JSON.stringify(ids))) {
      throw new BadRequestException('مرجع تصویر در دسترس نیست. دوباره انتخاب کنید.');
    }
    const { origin, publisher, url, imageUrl } = item.info;
    return { data: item.data, reference: { origin, publisher, url, imageUrl } };
  }
}
