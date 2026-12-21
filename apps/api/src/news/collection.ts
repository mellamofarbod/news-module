import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { Endpoint, Prisma } from '@prisma/client';
import { EnvHttpProxyAgent, fetch } from 'undici';
import { defaultKeywords, sources } from './catalog';
import { canonicalUrl, CollectedReport, hostMatches, matchesTerms, normalize, parseRss, parseTelegram, parseTrends, similarity } from './content';
import { Database, mode, reviewer } from './database';

const wireKeywords = ['Iran', 'Tehran', 'Hormuz'];
const interval = 5 * 60_000;
const maxResponseBytes = 6_000_000;
const client = new EnvHttpProxyAgent();
type CollectionEndpoint = Endpoint & { source: { site: string; kind: string } };
type Transaction = Prisma.TransactionClient;
const unique = <T>(values: T[]) => [...new Set(values)];

@Injectable()
export class Collection implements OnApplicationBootstrap {
  private readonly log = new Logger(Collection.name);
  private running = false;

  constructor(private readonly db: Database) {}

  get active() { return this.running; }

  onApplicationBootstrap() {
    if (mode === 'live') void this.refresh();
  }

  @Interval(interval)
  async schedule() { await this.refresh(); }

  async refresh() {
    if (mode === 'demo' || this.running) return;
    this.running = true;
    try {
      const endpoints = await this.db.endpoint.findMany({
        where: { enabled: true, source: { enabled: true } },
        include: { source: true },
        orderBy: { id: 'asc' },
      });
      // Keep requests to each host serial so sources sharing a host are polled politely.
      const groups = Map.groupBy(endpoints, endpoint => new URL(endpoint.url).hostname);
      const queues = [...groups.values()];
      const reviewerRecord = await this.db.user.findUniqueOrThrow({ where: { id: reviewer } });
      const settings = reviewerRecord.preferences as { keywords?: string[] };
      const keywords = settings.keywords ?? defaultKeywords;
      await Promise.all(Array.from({ length: Math.min(5, queues.length) }, async () => {
        while (queues.length) {
          for (const endpoint of queues.shift() ?? []) await this.collect(endpoint, endpoint.source.kind === 'INTERNATIONAL' ? wireKeywords : keywords);
        }
      }));
    } catch (error) {
      this.log.error(error instanceof Error ? error.message : 'Collection failed');
    } finally {
      this.running = false;
    }
  }

  private async collect(endpoint: CollectionEndpoint, keywords: string[]) {
    const now = new Date();
    try {
      const headers: Record<string, string> = { 'user-agent': 'NewsroomReader/0.1', accept: '*/*' };
      if (endpoint.adapter !== 'telegram' && endpoint.etag) headers['if-none-match'] = endpoint.etag;
      if (endpoint.adapter !== 'telegram' && endpoint.modified) headers['if-modified-since'] = endpoint.modified;
      const url = new URL(endpoint.url);
      if (endpoint.adapter === 'google' && (endpoint.source.kind === 'INTERNATIONAL' || endpoint.source.kind === 'DISCOVERY')) {
        const terms = keywords.map(normalize).filter(Boolean).slice(0, 20).map(term => '"' + term + '"').join(' OR ');
        const site = endpoint.source.kind === 'INTERNATIONAL' ? 'site:' + new URL(endpoint.source.site).hostname.replace(/^www\./, '') + ' ' : '';
        url.searchParams.set('q', site + '(' + terms + ')');
      }
      const response = await fetch(url, { dispatcher: client, signal: AbortSignal.timeout(15_000), headers });
      if (response.status !== 304) {
        if (!response.ok) {
          await response.body?.cancel();
          throw new Error('HTTP ' + response.status);
        }
        const stream = response.body?.getReader();
        const chunks: Uint8Array[] = [];
        let length = 0;
        if (stream) {
          for (;;) {
            const chunk = await stream.read();
            if (chunk.done) break;
            length += chunk.value.byteLength;
            if (length > maxResponseBytes) {
              await stream.cancel();
              throw new Error('حجم خوراک از حد مجاز بیشتر است');
            }
            chunks.push(chunk.value);
          }
        }
        const body = Buffer.concat(chunks).toString('utf-8');
        if (endpoint.adapter === 'trends') {
          for (const trend of parseTrends(body)) {
            const data = { ...trend, mode, region: endpoint.collection };
            await this.db.trend.upsert({
              where: { mode_region_term_publishedAt: { mode, region: data.region, term: data.term, publishedAt: data.publishedAt } },
              create: data, update: data,
            });
          }
        } else {
          const items = endpoint.adapter === 'telegram'
            ? parseTelegram(body, new URL(endpoint.source.site).pathname.slice(1))
            : parseRss(body, endpoint.adapter === 'google');
          for (const report of items.slice(0, 100)) {
            if (endpoint.source.kind === 'INTERNATIONAL') {
              if (endpoint.adapter === 'google' && !hostMatches(report.publisherUrl, endpoint.source.site)) continue;
              if (!matchesTerms(report.title + ' ' + report.summary, keywords)) continue;
            }
            if (endpoint.source.kind === 'DISCOVERY') {
              if (!matchesTerms(report.title + ' ' + report.summary, keywords)) continue;
              if (sources.some(source => source.kind === 'INTERNATIONAL' && hostMatches(report.publisherUrl, source.site))) continue;
            }
            await this.persist(endpoint, report, now);
          }
        }
      }
      await this.db.endpoint.update({
        where: { id: endpoint.id },
        data: {
          lastAttempt: now, lastSuccess: now, health: 'OK', error: null,
          etag: response.status === 304 ? endpoint.etag : response.headers.get('etag'),
          modified: response.status === 304 ? endpoint.modified : response.headers.get('last-modified'),
        },
      });
    } catch (error) {
      const description = error instanceof Error ? error.message : 'خطای دریافت خوراک';
      const cause = error instanceof Error && error.cause instanceof Error ? ' · ' + error.cause.message : '';
      await this.db.endpoint.update({
        where: { id: endpoint.id }, data: { lastAttempt: now, health: 'ERROR', error: (description + cause).slice(0, 250) },
      });
      this.log.warn(endpoint.id + ' · ' + description + cause);
    }
  }

  private async persist(endpoint: CollectionEndpoint, input: CollectedReport, observedAt: Date) {
    await this.db.$transaction(async tx => {
      // Collection queues can discover the same publisher at the same time.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'newsroom-collection'}))`;
      const incomingUrl = canonicalUrl(input.url);
      const headline = normalize(input.title);
      let sourceId = endpoint.sourceId;
      if (input.via === 'Google News' && ['WORLD', 'DISCOVERY'].includes(endpoint.source.kind) && input.publisherUrl) {
        const publisherHost = new URL(input.publisherUrl).hostname.replace(/^www\./, '');
        const known = sources.find(source => ['LOCAL', 'INTERNATIONAL'].includes(source.kind) && hostMatches(input.publisherUrl, source.site));
        sourceId = known?.id ?? 'publisher:' + publisherHost;
        if (!known) await tx.source.upsert({
          where: { id: sourceId },
          create: { id: sourceId, name: input.publisher || publisherHost, kind: endpoint.source.kind, site: input.publisherUrl, color: 'gray' },
          update: {},
        });
      }
      const externalId = endpoint.adapter === 'telegram' ? input.externalId : incomingUrl;
      const exact = await tx.report.findUnique({ where: { mode_sourceId_externalId: { mode, sourceId, externalId } } });
      // Search feeds have opaque URLs. Reconcile an exact title only within its actual publisher.
      const candidate = !exact && headline.length >= 16
        ? (await tx.report.findMany({
          where: { mode, sourceId, sortAt: { gte: new Date((input.publishedAt ?? observedAt).getTime() - 48 * 3_600_000) } },
          orderBy: { sortAt: 'desc' }, take: 180,
        })).find(item => normalize(item.title) === headline && (item.via === 'Google News' || input.via === 'Google News') &&
          Math.abs(item.sortAt.getTime() - (input.publishedAt ?? observedAt).getTime()) < 48 * 3_600_000)
        : undefined;
      const existing = exact ?? candidate;
      const backgroundOnly = !existing?.collections.includes('feed') && !['feed', 'discovery'].includes(endpoint.collection);
      const preferIncoming = !existing || existing.via === input.via || input.via !== 'Google News';
      const title = preferIncoming ? input.title : existing.title;
      const summary = (preferIncoming && input.summary) || existing?.summary || '';
      const text = (preferIncoming && input.text) || existing?.text || '';
      const publishedAt = preferIncoming && input.publishedAt || existing?.publishedAt || null;
      const data = {
        title, summary, text, publishedAt, sortAt: publishedAt ?? existing?.observedAt ?? observedAt,
        url: preferIncoming ? input.url : existing.url, searchable: normalize(title + ' ' + summary + ' ' + text),
        sections: unique([...(existing?.sections ?? []), ...input.section, ...(endpoint.section ? [endpoint.section] : []),
          ...(input.section.some(section => /^(اقتصاد|اقتصادی|economy|business)$/i.test(section)) ? ['economy'] : [])]),
        collections: unique([...(existing?.collections ?? []), endpoint.collection]), media: unique([...(existing?.media ?? []), ...input.media]),
        language: /[\u0600-\u06ff]/.test(title) ? 'fa' : 'en', via: preferIncoming ? input.via : existing.via,
        imageUrl: input.imageUrl || existing?.imageUrl || null, access: text ? 'TEXT' : summary ? 'EXCERPT' : 'HEADLINE',
        sourceBreaking: preferIncoming ? input.breaking : existing.sourceBreaking,
        forwardUrl: input.forwardUrl ?? existing?.forwardUrl, forwardLabel: input.forwardLabel ?? existing?.forwardLabel,
        engagementViews: input.engagementViews ?? existing?.engagementViews,
        attributedUrls: unique([...(existing?.attributedUrls ?? []), ...input.attributedUrls]),
      };
      if (existing) {
        const changed = existing.title !== title || existing.summary !== summary || existing.text !== text;
        if (changed) await tx.revision.create({
          data: { reportId: existing.id, title: existing.title, summary: existing.summary, text: existing.text, observedAt },
        });
        const updated = await tx.report.update({
          where: { id: existing.id },
          data: { ...data, externalId: preferIncoming && input.via !== 'Google News' ? externalId : existing.externalId, ...(changed ? { translation: null } : {}) },
        });
        if (!backgroundOnly && !updated.eventId && !updated.editorGrouped) await this.group(tx, updated);
        if (!existing.collections.includes('feed') && updated.collections.includes('feed') && observedAt.getTime() - existing.observedAt.getTime() < interval * 2) await this.alert(tx, updated);
      } else {
        const row = await tx.report.create({ data: { ...data, mode, sourceId, externalId, observedAt, firstVia: input.via } });
        if (!backgroundOnly) await this.group(tx, row);
        if (endpoint.collection === 'feed' || endpoint.collection === 'discovery') await this.alert(tx, row);
      }
    }, { timeout: 15_000 });
  }

  private async alert(tx: Transaction, row: { id: string; sourceId: string; searchable: string }) {
    const watches = await tx.watch.findMany({ where: { mode, userId: reviewer } });
    const hits = watches.filter(watch => (!watch.sourceIds.length || watch.sourceIds.includes(row.sourceId)) && matchesTerms(row.searchable, watch.terms));
    if (hits.length) await tx.alert.createMany({ data: hits.map(watch => ({ watchId: watch.id, reportId: row.id })), skipDuplicates: true });
  }

  private async group(tx: Transaction, row: {
    id: string; title: string; summary: string; sortAt: Date; url: string; forwardUrl: string | null; attributedUrls: string[];
  }) {
    const window = 36 * 3_600_000;
    const candidates = await tx.report.findMany({
      where: { mode, id: { not: row.id }, sortAt: { gte: new Date(row.sortAt.getTime() - window), lte: new Date(row.sortAt.getTime() + window) } },
      orderBy: { sortAt: 'desc' }, take: 240,
    });
    const rowLinks = new Set(row.attributedUrls.map(canonicalUrl));
    const related = candidates.flatMap(item => {
      const href = canonicalUrl(item.url);
      const forwards = row.forwardUrl && canonicalUrl(row.forwardUrl) === href;
      const reverseForward = item.forwardUrl && canonicalUrl(item.forwardUrl) === canonicalUrl(row.url);
      const cited = rowLinks.has(href);
      const reverseCitation = item.attributedUrls.some(url => canonicalUrl(url) === canonicalUrl(row.url));
      const comparison = similarity(row.title + ' ' + row.summary.slice(0, 240), item.title + ' ' + item.summary.slice(0, 240));
      const titleComparison = similarity(row.title, item.title);
      const score = Math.max(comparison.score, titleComparison.score);
      const close = comparison.shared >= 3 && comparison.score >= .32 || titleComparison.shared >= 3 && titleComparison.score >= .43;
      if (!(forwards || reverseForward || cited || reverseCitation || close)) return [];
      const direct = forwards || cited;
      const reverse = reverseForward || reverseCitation;
      const kind = forwards || reverseForward ? 'FORWARD' : cited || reverseCitation ? 'ATTRIBUTION' : 'SIMILARITY';
      const explanation = kind === 'FORWARD' ? 'پیوند بازنشر در پیام تلگرام' : kind === 'ATTRIBUTION' ? 'پیوند مستقیم در متن منبع' : 'واژه‌های مشترک و زمان انتشار نزدیک';
      return [{ item, fromId: !direct && reverse ? item.id : row.id, toId: !direct && reverse ? row.id : item.id, kind, score, explanation }];
    }).sort((a, b) => Number(b.kind !== 'SIMILARITY') - Number(a.kind !== 'SIMILARITY') || b.score - a.score);
    const best = related[0];
    const eventId = best?.item.eventId ?? (await tx.event.create({
      data: { mode, title: best?.item.title ?? row.title, firstSeen: best && best.item.sortAt < row.sortAt ? best.item.sortAt : row.sortAt },
    })).id;
    if (best && !best.item.eventId && !best.item.editorGrouped) await tx.report.update({ where: { id: best.item.id }, data: { eventId } });
    await tx.report.update({ where: { id: row.id }, data: { eventId } });
    await tx.event.update({ where: { id: eventId }, data: { updatedAt: new Date() } });
    if (related.length) await tx.evidence.createMany({
      data: related.slice(0, 12).map(({ fromId, toId, kind, explanation, score }) => ({ fromId, toId, kind, explanation, score: kind === 'SIMILARITY' ? score : null })),
      skipDuplicates: true,
    });
  }
}
