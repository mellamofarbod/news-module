import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Evidence, FeedFilters, IntelRow, NewsEvent, Report, Revision, SourceKind, Status } from '../../../../packages/shared/src';
import { defaultKeywords, sources } from './catalog';
import { Collection } from './collection';
import { canonicalUrl, matchesTerms, normalize, publicUrl, similarity } from './content';
import { Database, defaultPreferences, mode, reviewer } from './database';

const includeReport = { source: true, states: { where: { userId: reviewer } } } as const;
type ReportRow = Prisma.ReportGetPayload<{ include: typeof includeReport }>;
const groupInclude = { reports: { include: includeReport, orderBy: [{ sortAt: 'asc' }, { id: 'asc' }] } } satisfies Prisma.EventInclude;
const wire = {
  collections: { has: 'feed' }, wireEligible: true,
  sourceId: { in: sources.filter(s => ['LOCAL', 'INTERNATIONAL', 'SOCIAL'].includes(s.kind)).map(s => s.id) },
};
const hour = 3_600_000;

export function reportView(row: ReportRow, includeText = true): Report {
  return {
    id: row.id, title: row.title, summary: row.summary, text: includeText ? row.text : '', url: row.url,
    imageUrl: row.imageUrl, language: row.language, sections: row.sections, collections: row.collections,
    via: row.via, eventId: row.eventId, translation: row.translation, media: row.media,
    forwardUrl: row.forwardUrl, forwardLabel: row.forwardLabel, engagementViews: row.engagementViews,
    publishedAt: row.publishedAt?.toISOString() ?? null, observedAt: row.observedAt.toISOString(),
    sortAt: row.sortAt.toISOString(), read: row.states[0]?.read ?? false, bookmarked: row.states[0]?.bookmarked ?? false,
    breaking: row.editorBreaking ?? row.sourceBreaking, demo: row.mode === 'demo',
    source: { ...row.source, kind: row.source.kind as SourceKind }, access: row.access as Report['access'],
  };
}

const breakingWhere: Prisma.ReportWhereInput = { OR: [{ editorBreaking: true }, { editorBreaking: null, sourceBreaking: true }] };
const readWhere: Prisma.ReportWhereInput = { states: { none: { userId: reviewer, read: true } } };
const bookmarkWhere: Prisma.ReportWhereInput = { states: { some: { userId: reviewer, bookmarked: true } } };

@Injectable()
export class NewsService {
  constructor(readonly db: Database, private readonly collection: Collection) {}

  async status(aiConfigured: boolean): Promise<Status> {
    const feed = { mode, ...wire };
    const [news, unread, breaking, bookmarks, alerts, latest] = await Promise.all([
      this.db.report.count({ where: feed }),
      this.db.report.count({ where: { ...feed, ...readWhere } }),
      this.db.report.count({ where: { ...feed, ...breakingWhere } }),
      this.db.report.count({ where: { mode, ...bookmarkWhere } }),
      this.db.alert.count({ where: { watch: { mode, userId: reviewer }, acknowledged: false } }),
      this.db.endpoint.aggregate({ _max: { lastSuccess: true }, where: { enabled: true, source: { enabled: true } } }),
    ]);
    return {
      mode, aiConfigured, running: this.collection.active, intervalMinutes: 5,
      counts: { news, unread, breaking, bookmarks, alerts },
      lastSuccess: mode === 'demo' ? null : latest._max.lastSuccess?.toISOString() ?? null,
    };
  }

  async preferences() {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: reviewer } });
    return { ...defaultPreferences, keywords: defaultKeywords, ...user.preferences as Prisma.JsonObject };
  }

  async updatePreferences(update: Record<string, string | number | boolean | string[]>) {
    await this.db.$transaction(async tx => {
      await tx.$executeRaw`UPDATE "User" SET preferences = preferences || ${JSON.stringify(update)}::jsonb WHERE id = ${reviewer}`;
      if (update.keywords) await tx.endpoint.updateMany({
        where: { sourceId: 'google-iran' },
        data: { etag: null, modified: null },
      });
    });
    return this.preferences();
  }

  async sources() {
    const rows = await this.db.source.findMany({
      where: { id: { not: { startsWith: 'publisher:' } } },
      include: { endpoints: { orderBy: { id: 'asc' } } },
    });
    const [{ midnight }] = await this.db.$queryRaw<{ midnight: Date }[]>`
      SELECT date_trunc('day', now() AT TIME ZONE 'Asia/Tehran') AT TIME ZONE 'Asia/Tehran' AS midnight`;
    const where = { mode, ...wire };
    const [latest, today, unread, sections] = await Promise.all([
      this.db.report.groupBy({ by: ['sourceId'], where, _max: { publishedAt: true } }),
      this.db.report.groupBy({ by: ['sourceId'], where: { ...where, sortAt: { gte: midnight } }, _count: true }),
      this.db.report.groupBy({ by: ['sourceId'], where: { ...where, ...readWhere }, _count: true }),
      this.db.$queryRaw<{ sourceId: string; section: string }[]>`
        SELECT DISTINCT "sourceId", unnest(sections) AS section FROM "Report"
        WHERE mode = ${mode} AND "wireEligible" AND 'feed' = ANY(collections) ORDER BY 1, 2`,
    ]);
    const order = ['irna', 'isna', 'tasnim', 'ecoiran', 'journalists', 'bloomberg', 'economist', 'cnbc', 'reuters', 'google-iran', 'google-world', 'google-trends', 'manual'];
    return rows.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)).map(source => ({
      ...source, activity: {
        unread: unread.find(item => item.sourceId === source.id)?._count ?? 0,
        today: today.find(item => item.sourceId === source.id)?._count ?? 0,
        latest: latest.find(item => item.sourceId === source.id)?._max.publishedAt?.toISOString() ?? null,
        sections: sections.filter(item => item.sourceId === source.id).map(item => item.section),
      }, endpoints: source.endpoints.map(({ etag: _etag, modified: _modified, ...endpoint }) =>
        mode === 'demo' ? { ...endpoint, health: 'DEMO', lastAttempt: null, lastSuccess: null, error: null } : endpoint),
    }));
  }

  async toggleSource(id: string, enabled: boolean, endpoint = false) {
    const result = endpoint
      ? await this.db.endpoint.updateMany({ where: { id }, data: { enabled } })
      : await this.db.source.updateMany({ where: { id: { equals: id, not: { startsWith: 'publisher:' } } }, data: { enabled } });
    if (!result.count) throw new NotFoundException('منبع پیدا نشد');
    return { id, enabled };
  }

  private async feedWhere(filters: FeedFilters) {
    const scoped = filters.flag === 'bookmarks' ? {} :
      filters.region && filters.region !== 'feed' ? { collections: { has: filters.region } } :
      filters.source === 'manual' ? { collections: { has: 'feed' } } : wire;
    const conditions: Prisma.ReportWhereInput[] = [{ mode, ...scoped }];
    if (filters.flag === 'unread') conditions.push(readWhere);
    if (filters.flag === 'bookmarks') conditions.push(bookmarkWhere);
    if (filters.flag === 'breaking') conditions.push(breakingWhere);
    if (filters.source) conditions.push({ sourceId: filters.source });
    if (filters.kind) conditions.push({ source: { kind: filters.kind } });
    if (filters.section) conditions.push({ sections: { has: filters.section } });
    if (filters.language) conditions.push({ language: filters.language });
    if (filters.period) conditions.push({ sortAt: { gte: new Date(Date.now() - Number(filters.period) * hour) } });
    if (filters.group) {
      const group = await this.db.sourceGroup.findFirst({ where: { id: filters.group, userId: reviewer } });
      conditions.push({ sourceId: { in: group?.sourceIds ?? [] } });
    }
    const query = normalize(filters.q ?? '');
    if (query) for (const term of query.split(' ').slice(0, 12)) conditions.push({ searchable: { contains: term } });
    return { AND: conditions };
  }

  async feed(filters: FeedFilters, cursor?: string, until?: string) {
    const where = await this.feedWhere(filters);
    const [total, latest, rows] = await Promise.all([
      this.db.report.count({ where }),
      this.db.report.aggregate({ where, _max: { observedAt: true } }),
      this.db.report.findMany({
        where: { AND: [...where.AND, ...(until ? [{ observedAt: { lte: new Date(until) } }] : [])] },
        orderBy: [{ sortAt: 'desc' }, { id: 'desc' }], include: includeReport, take: 41,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      }),
    ]);
    const items = rows.slice(0, 40).map(row => reportView(row, filters.source === row.sourceId && row.source.kind === 'SOCIAL'));
    return { items, next: rows.length > 40 ? items.at(-1)!.id : null, total, latest: latest._max.observedAt?.toISOString() ?? null };
  }

  async requireReport(id: string) {
    const row = await this.db.report.findFirst({ where: { id, mode }, include: includeReport });
    if (!row) throw new NotFoundException('مطلب پیدا نشد');
    return row;
  }

  async reports(ids: string[]) {
    const rows = await this.db.report.findMany({ where: { mode, id: { in: ids } }, include: includeReport });
    const byId = new Map(rows.map(row => [row.id, reportView(row)]));
    return [...new Set(ids)].flatMap(id => byId.has(id) ? [byId.get(id)!] : []);
  }

  async report(id: string) {
    const row = await this.requireReport(id);
    const [event, history] = await Promise.all([
      row.eventId ? this.event(row.eventId).catch(error => {
        if (error instanceof NotFoundException) return null;
        throw error;
      }) : null,
      this.db.revision.findMany({ where: { reportId: id }, orderBy: { observedAt: 'desc' }, take: 50 }),
    ]);
    const revisions: Revision[] = history.map(revision => ({ ...revision, observedAt: revision.observedAt.toISOString() }));
    return { ...reportView(row), event, revisions };
  }

  async state(id: string, data: { read?: boolean; bookmarked?: boolean; breaking?: boolean }) {
    await this.requireReport(id);
    const { breaking, ...state } = data;
    await this.db.$transaction(async tx => {
      if (breaking !== undefined) await tx.report.update({ where: { id }, data: { editorBreaking: breaking } });
      if (Object.keys(state).length) await tx.newsState.upsert({
        where: { userId_reportId: { userId: reviewer, reportId: id } },
        create: { userId: reviewer, reportId: id, ...state },
        update: state,
      });
    });
    return reportView(await this.requireReport(id));
  }

  async suggestions(ids: string[]) {
    const selected = await this.reports(ids);
    if (!selected.length) return [];
    const events = selected.flatMap(r => r.eventId ? [r.eventId] : []);
    const windows = selected.map(r => ({
      sortAt: { gte: new Date(Date.parse(r.sortAt) - 48 * hour), lte: new Date(Date.parse(r.sortAt) + 48 * hour) },
    }));
    const base = { mode, ...wire, id: { notIn: ids } };
    const [linked, recent] = await Promise.all([
      this.db.report.findMany({ where: { ...base, eventId: { in: events } }, include: includeReport, orderBy: { sortAt: 'desc' }, take: 60 }),
      this.db.report.findMany({ where: { ...base, OR: windows }, include: includeReport, orderBy: { sortAt: 'desc' }, take: 400 }),
    ]);
    const candidates = new Map([...linked, ...recent].map(row => [row.id, row]));
    return [...candidates.values()].flatMap(row => {
      const sameEvent = Boolean(row.eventId && events.includes(row.eventId));
      let score = 0;
      for (const report of selected) {
        const match = similarity(report.title + ' ' + report.summary, row.title + ' ' + row.summary);
        if (match.shared >= 2) score = Math.max(score, match.score);
      }
      if (!sameEvent && score < .18) return [];
      return [{ score: score + Number(sameEvent), report: reportView(row, false),
        reason: sameEvent ? 'پوشش همین رویداد' : 'شباهت متن و نزدیکی زمان انتشار' }];
    }).sort((a, b) => b.score - a.score).slice(0, 5).map(({ report, reason }) => ({ report, reason }));
  }

  async events(filters: FeedFilters) {
    const where = await this.feedWhere(filters);
    const latest = await this.db.report.groupBy({
      by: ['eventId'], where: { ...where, eventId: { not: null } },
      _max: { sortAt: true }, _count: true, orderBy: { _max: { sortAt: 'desc' } }, take: 80,
    });
    const events = await this.db.event.findMany({
      where: { mode, id: { in: latest.map(row => row.eventId!) } },
      include: { reports: { where, include: includeReport, orderBy: { sortAt: 'desc' }, take: 1 } },
    });
    return latest.flatMap(group => {
      const row = events.find(event => event.id === group.eventId);
      if (!row?.reports.length) return [];
      return [{ ...this.eventView(row, [], group._count), title: row.reports[0].editorGrouped ? row.title : row.reports[0].title,
        updatedAt: group._max.sortAt!.toISOString() }];
    });
  }

  private eventView(row: Prisma.EventGetPayload<{ include: typeof groupInclude }>, evidence: Evidence[], count = row.reports.length): NewsEvent {
    return {
      id: row.id, title: row.title, subtitle: row.subtitle,
      updatedAt: row.updatedAt.toISOString(), firstSeen: (row.reports.find(report => report.publishedAt)?.publishedAt ?? row.firstSeen).toISOString(),
      count, sources: new Set(row.reports.map(report => report.sourceId)).size, reports: row.reports.map(row => reportView(row)), evidence,
    };
  }

  async event(id: string, filters?: FeedFilters) {
    const where = filters ? await this.feedWhere(filters) : { wireEligible: true };
    const row = await this.db.event.findFirst({ where: { id, mode, reports: { some: where } },
      include: { reports: { ...groupInclude.reports, where } } });
    if (!row) throw new NotFoundException('رویداد پیدا نشد');
    const ids = row.reports.map(report => report.id);
    const evidence = await this.db.evidence.findMany({
      where: { fromId: { in: ids }, toId: { in: ids } },
    });
    if (filters && !row.reports.some(r => r.editorGrouped)) row.title = row.reports.at(-1)!.title;
    return this.eventView(row, evidence.map(item => ({ ...item, kind: item.kind as Evidence['kind'] })));
  }

  async correctEvent(title: string, reportIds: string[], eventId?: string, mergeIds: string[] = []) {
    const resultId = await this.db.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'newsroom-collection'}))`;
      const target = eventId ? await tx.event.findFirst({ where: { mode, id: eventId } }) : null;
      if (eventId && !target) throw new NotFoundException('رویداد مقصد پیدا نشد');
      const selected = await tx.report.findMany({ where: { mode, OR: [{ id: { in: reportIds } }, { eventId: { in: mergeIds } }] } });
      if (!selected.length || reportIds.some(id => !selected.some(row => row.id === id))) throw new BadRequestException('مطالب انتخاب شده معتبر نیستند');
      const event = target
        ? await tx.event.update({ where: { id: target.id }, data: { title } })
        : await tx.event.create({ data: { title, mode, firstSeen: new Date(Math.min(...selected.map(row => row.sortAt.getTime()))) } });
      const ids = selected.map(row => row.id);
      await tx.report.updateMany({ where: { id: { in: ids } }, data: { eventId: event.id, editorGrouped: true } });
      const anchor = await tx.report.findFirst({ where: { eventId: event.id, editorGrouped: true }, orderBy: { sortAt: 'asc' } });
      if (anchor) await tx.evidence.createMany({
        data: ids.filter(id => id !== anchor.id).map(id => ({
          fromId: id, toId: anchor.id, kind: 'EDITOR', explanation: 'دسته‌بندی به انتخاب تحریریه',
        })), skipDuplicates: true,
      });
      await tx.event.deleteMany({ where: { mode, reports: { none: {} } } });
      return event.id;
    });
    return this.event(resultId);
  }

  async manual(input: { url: string; title: string; text?: string; sourceId?: string }) {
    const url = publicUrl(input.url);
    if (!url) throw new BadRequestException('پیوند باید با http یا https آغاز شود');
    const title = input.title.trim();
    const text = input.text?.trim() ?? '';
    const source = input.sourceId ? await this.db.source.findUnique({ where: { id: input.sourceId } }) : null;
    const sourceId = source?.id ?? 'manual';
    const externalId = canonicalUrl(url);
    const id = await this.db.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'newsroom-collection'}))`;
      const existing = await tx.report.findUnique({ where: { mode_sourceId_externalId: { mode, sourceId, externalId } } });
      if (existing) return existing.id;
      const row = await tx.report.create({ data: {
        mode, source: { connect: { id: sourceId } }, externalId, url, title, text, summary: text.slice(0, 320),
        searchable: normalize(title + ' ' + text), sortAt: new Date(), collections: ['feed'], access: text ? 'TEXT' : 'HEADLINE',
        via: 'ثبت دستی', language: /[\u0600-\u06ff]/.test(title) ? 'fa' : 'en', media: [], sections: [], attributedUrls: [],
        event: { create: { mode, title } },
      } });
      const watches = await tx.watch.findMany({ where: { mode, userId: reviewer } });
      const alerts = watches.filter(watch => (!watch.sourceIds.length || watch.sourceIds.includes(row.sourceId)) && matchesTerms(row.searchable, watch.terms));
      if (alerts.length) await tx.alert.createMany({ data: alerts.map(watch => ({ watchId: watch.id, reportId: row.id })) });
      return row.id;
    });
    return this.report(id);
  }

  async intel(hours: number) {
    const now = Date.now();
    const window = hours * hour;
    const start = now - window;
    const rows = await this.db.report.findMany({
      where: { mode, wireEligible: true, eventId: { not: null }, collections: { hasSome: ['feed', 'discovery'] }, sortAt: { gte: new Date(start - window), lte: new Date(now) } },
      include: { ...includeReport, event: true }, orderBy: { sortAt: 'desc' },
    });
    const history = Array<number>(8).fill(0);
    const groups = Map.groupBy(rows, row => row.eventId!);
    const results: IntelRow[] = [];
    for (const [id, reports] of groups) {
      const current = reports.filter(row => row.sortAt.getTime() >= start);
      if (!current.length) continue;
      const bins = Array<number>(8).fill(0);
      current.forEach(row => {
        const index = Math.min(7, Math.floor((row.sortAt.getTime() - start) / (window / 8)));
        bins[index]++;
        history[index]++;
      });
      const distinct = new Set<string>();
      let duplicates = 0;
      for (const row of current) {
        const normalized = normalize(row.title);
        if (distinct.has(normalized) || [...distinct].some(title => similarity(title, normalized).score >= .85)) duplicates++;
        else distinct.add(normalized);
      }
      results.push({ id, title: reports[0].event!.title, current: current.length, previous: reports.length - current.length,
        sources: new Set(current.map(row => row.sourceId)).size, duplicates, history: bins });
    }
    const covered = [...results].sort((a, b) => b.sources - a.sources || b.current - a.current).slice(0, 10);
    const trending = results.filter(row => row.current > row.previous && row.current >= 2)
      .sort((a, b) => (b.current - b.previous) / Math.max(1, b.previous) - (a.current - a.previous) / Math.max(1, a.previous) || b.sources - a.sources).slice(0, 10);
    const breaking = rows.filter(row => row.editorBreaking ?? row.sourceBreaking).slice(0, 12).map(row => reportView(row, false));
    const formatter = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' });
    return { trending, covered, emerging: trending.filter(row => !row.previous).slice(0, 8), breaking,
      history: history.map((count, index) => ({ count, label: formatter.format(start + (index + 1) * window / 8) })) };
  }

  async trends(region: string, iran: boolean) {
    const [rows, settings] = await Promise.all([
      this.db.trend.findMany({ where: { mode, region, publishedAt: { gte: new Date(Date.now() - 48 * hour) } }, orderBy: { publishedAt: 'desc' }, take: 150 }),
      this.preferences(),
    ]);
    const terms = new Set<string>();
    const keywords = Array.isArray(settings.keywords) ? settings.keywords.map(String).map(normalize) : defaultKeywords.map(normalize);
    return rows.filter(row => {
      const key = normalize(row.term);
      if (terms.has(key) || iran && !keywords.some(word => (' ' + key + ' ').includes(' ' + word + ' '))) return false;
      terms.add(key);
      return true;
    }).slice(0, 30);
  }
}
