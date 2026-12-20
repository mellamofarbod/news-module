import { PrismaClient } from '@prisma/client';
import { bootstrapCatalog } from './news/database';
import { normalize } from './news/content';

const db = new PrismaClient();
const sample = [
  ['irna', 'بانک مرکزی بسته تازه سیاست ارزی را اعلام کرد', 'جزئیات سازوکار جدید عرضه ارز و برنامه بانک مرکزی برای بازار ارز تجاری اعلام شد.', 'economy'],
  ['isna', 'جزئیات بسته تازه ارزی در نشست سخنگوی اقتصادی', 'در نشست امروز، سخنگوی اقتصادی درباره عرضه ارز در بازار تجاری و دوره اجرای سیاست جدید توضیح داد.', 'economy'],
  ['ecoiran', 'واکنش بازار به برنامه ارزی تازه بانک مرکزی', 'تحلیل اکوایران از تغییرات معاملات صبح امروز و واکنش معامله‌گران به اعلام سیاست جدید.', 'economy'],
  ['tasnim', 'افزایش عرضه ارز در بازار تجاری از هفته آینده', 'عرضه ارز در بازار تجاری پس از انتشار اطلاعیه جدید بانک مرکزی تغییر می‌کند.', 'economy'],
  ['reuters', 'Iran announces new currency measures as traders assess outlook', 'The central bank described a revised foreign-currency mechanism in an announcement on Sunday.', 'economy'],
  ['journalists', 'گفت‌وگو با دبیران اقتصادی درباره دستور کار امروز', 'چند دبیر اقتصادی درباره منابع قابل بررسی و پوشش خبرهای بازار گفت‌وگو کردند.', 'society'],
  ['bloomberg', 'Oil traders monitor shipping through the Strait of Hormuz', 'Market participants are watching shipping updates and maritime notices.', 'economy'],
  ['irna', 'افزایش ظرفیت حمل‌ونقل ریلی در بندر شهید رجایی', 'مسئولان بندر از تغییر ظرفیت جابه‌جایی بار در مسیر ریلی خبر دادند.', 'economy'],
  ['isna', 'پیش‌بینی بارش در استان‌های شمالی از امشب', 'سازمان هواشناسی برای چند استان شمالی کشور هشدار بارش صادر کرد.', 'weather'],
  ['economist', 'How Tehran is facing a shifting regional economy', 'A look at the trade routes that shape regional commerce.', 'economy'],
  ['cnbc', 'Global markets track the latest trading signals from Iran', 'A review of early moves in energy and currency markets.', 'economy'],
  ['google-world', 'World leaders gather for regional economic talks', 'A new round of economic talks opens this week.', 'world'],
  ['google-iran', 'Tehran trade routes draw renewed international interest', 'International coverage looks at changing links across the region.', 'world'],
];
const paragraphs = [
  'بانک مرکزی در اطلاعیه‌ای جزئیات تازه‌ای از نحوه عرضه ارز در بازار تجاری منتشر کرد. بر اساس این اطلاعیه، سازوکار ثبت سفارش به‌تدریج به‌روزرسانی می‌شود و راهنمای اجرای تغییرات در اختیار فعالان اقتصادی قرار می‌گیرد.',
  'سخنگوی اقتصادی در نشست خبری گفت زمان‌بندی اجرای تغییرات پس از پایان بررسی‌های فنی اعلام می‌شود. او افزود که اطلاعیه‌های تکمیلی از مسیر رسمی منتشر خواهد شد.',
  'معامله‌گران در آغاز روز منتظر جزئیات اجرایی بودند. رسانه‌ها بر جنبه‌های مختلف این سیاست تمرکز کرده‌اند و واکنش بازار در ساعات آینده روشن‌تر خواهد شد.',
];

async function seed() {
  await bootstrapCatalog(db);
  const now = Date.now();
  for (const [index, item] of sample.entries()) {
    const [sourceId, title, summary, section] = item;
    const id = 'demo-report-' + (index + 1);
    const eventId = index < 5 ? 'demo-currency' : 'demo-event-' + (index + 1);
    const publishedAt = new Date(now - (index + 1) * 7 * 60_000);
    const text = index === 0 ? paragraphs.join('\n\n') : index < 4 ? summary + '\n\n' + paragraphs[index - 1] : '';
    const kind = sourceId === 'google-world' ? 'world:US' : sourceId === 'google-iran' ? 'discovery' : 'feed';
    await db.event.upsert({
      where: { id: eventId }, create: {
        id: eventId, mode: 'demo', title: index < 5 ? 'اعلام سیاست ارزی تازه بانک مرکزی' : title, firstSeen: publishedAt,
        subtitle: index < 5 ? 'پوشش واکنش بازار و جزئیات عرضه ارز تجاری' : '',
      }, update: {},
    });
    const source = await db.source.findUniqueOrThrow({ where: { id: sourceId } });
    const data = {
      mode: 'demo', sourceId, externalId: id, title, summary, text, publishedAt, sortAt: publishedAt,
      searchable: normalize(title + ' ' + summary + ' ' + text), eventId, language: /[\u0600-\u06ff]/.test(title) ? 'fa' : 'en',
      via: 'داده نمایشی', url: source.site, sourceBreaking: index === 0,
      imageUrl: index === 0 ? '/demo-tehran.jpg' : null,
      sections: [section], collections: sourceId === 'google-world' ? [kind, 'world:GB', 'world:AE'] : [kind],
      access: text ? 'TEXT' : 'EXCERPT', attributedUrls: [], media: [],
    };
    await db.report.upsert({ where: { id }, create: { ...data, id }, update: data });
  }
  for (const index of [2, 3, 4, 5]) {
    const fromId = 'demo-report-' + index;
    const toId = 'demo-report-1';
    const kind = index === 2 ? 'ATTRIBUTION' : 'SIMILARITY';
    await db.evidence.upsert({
      where: { fromId_toId_kind: { fromId, toId, kind } },
      create: { fromId, toId, kind, explanation: index === 2 ? 'ارجاع به اطلاعیه نقل‌شده در گزارش' : 'پوشش مشترک و زمان انتشار نزدیک', score: index === 2 ? null : .54 },
      update: {},
    });
  }
  await db.revision.upsert({
    where: { id: 'demo-revision' }, update: {},
    create: { id: 'demo-revision', reportId: 'demo-report-1', title: 'بانک مرکزی از انتشار جزئیات سیاست ارزی خبر داد', summary: 'انتشار جزئیات بسته سیاست ارزی در دست بررسی است.', text: '', observedAt: new Date(now - 30 * 60_000) },
  });
  for (const [region, term] of [['IR', 'بازار ارز'], ['IR', 'آلودگی هوا'], ['US', 'Strait of Hormuz'], ['US', 'Winter weather'], ['GB', 'Global oil prices'], ['AE', 'Regional shipping']]) {
    const id = 'demo-trend-' + region + '-' + term;
    await db.trend.upsert({ where: { id }, create: { id, mode: 'demo', region, term, volume: '5000+', url: 'https://trends.google.com/trending?geo=' + region, related: [], publishedAt: new Date(now) }, update: { publishedAt: new Date(now) } });
  }
}
seed().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
