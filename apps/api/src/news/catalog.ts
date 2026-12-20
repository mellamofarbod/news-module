import type { SourceKind } from '../../../../packages/shared/src';

const google = (query: string) => 'https://news.google.com/rss/search?q=' + encodeURIComponent(query) + '&hl=en-US&gl=US&ceid=US:en';
export const iranQuery = 'Iran OR Iranian OR Tehran OR Hormuz OR ایران OR تهران OR هرمز';
export const regions = ['IR', 'US', 'GB', 'AE'] as const;
export const worldRegions = ['US', 'GB', 'AE'] as const;
export const defaultKeywords = ['Iran', 'Iranian', 'Iranians', 'Tehran', 'Teheran', 'Hormuz', 'Hormoz', 'ایران', 'ایرانی', 'ایرانیان', 'تهران', 'هرمز', 'تنگه هرمز'];

export const sources: { id: string; name: string; kind: SourceKind; site: string; color: string }[] = [
  { id: 'irna', name: 'ایرنا', kind: 'LOCAL', site: 'https://www.irna.ir', color: 'blue' },
  { id: 'isna', name: 'ایسنا', kind: 'LOCAL', site: 'https://www.isna.ir', color: 'green' },
  { id: 'tasnim', name: 'تسنیم', kind: 'LOCAL', site: 'https://www.tasnimnews.ir', color: 'amber' },
  { id: 'ecoiran', name: 'اکوایران', kind: 'SOCIAL', site: 'https://t.me/ecoiran_webtv', color: 'sky' },
  { id: 'journalists', name: 'باشگاه روزنامه‌نگاران ایران', kind: 'SOCIAL', site: 'https://t.me/JournalistsClub1', color: 'violet' },
  { id: 'bloomberg', name: 'بلومبرگ', kind: 'INTERNATIONAL', site: 'https://www.bloomberg.com', color: 'violet' },
  { id: 'economist', name: 'اکونومیست', kind: 'INTERNATIONAL', site: 'https://www.economist.com', color: 'red' },
  { id: 'cnbc', name: 'سی‌ان‌بی‌سی', kind: 'INTERNATIONAL', site: 'https://www.cnbc.com', color: 'blue' },
  { id: 'reuters', name: 'رویترز', kind: 'INTERNATIONAL', site: 'https://www.reuters.com', color: 'amber' },
  { id: 'google-iran', name: 'Google News · ایران', kind: 'DISCOVERY', site: 'https://news.google.com', color: 'blue' },
  { id: 'google-world', name: 'Google News · جهان', kind: 'WORLD', site: 'https://news.google.com', color: 'blue' },
  { id: 'google-trends', name: 'Google Trends', kind: 'TRENDS', site: 'https://trends.google.com', color: 'green' },
  { id: 'manual', name: 'ثبت دستی', kind: 'MANUAL', site: '', color: 'gray' },
];

type EndpointConfig = { id: string; sourceId: string; label: string; url: string; adapter: string; collection: string; section?: string };
const rss = (id: string, sourceId: string, label: string, url: string, section?: string): EndpointConfig =>
  ({ id, sourceId, label, url, adapter: 'rss', collection: 'feed', section });
const latest = 'آخرین خبرها';

export const endpoints: EndpointConfig[] = [
  rss('irna-all', 'irna', latest, 'https://www.irna.ir/rss'),
  rss('irna-economy', 'irna', 'اقتصاد', 'https://www.irna.ir/rss/tp/20', 'economy'),
  rss('isna-all', 'isna', latest, 'https://www.isna.ir/rss'),
  rss('isna-economy', 'isna', 'اقتصاد', 'https://www.isna.ir/rss/tp/34', 'economy'),
  rss('tasnim-all', 'tasnim', latest, 'https://www.tasnimnews.ir/fa/rss/feed/0/0/8/0/AllStories'),
  rss('tasnim-economy', 'tasnim', 'اقتصاد', 'https://www.tasnimnews.ir/fa/rss/feeds/7/0/0/0', 'economy'),
  { id: 'ecoiran-telegram', sourceId: 'ecoiran', label: 'کانال تلگرام', url: 'https://t.me/s/ecoiran_webtv', adapter: 'telegram', collection: 'feed' },
  { id: 'journalists-telegram', sourceId: 'journalists', label: 'کانال تلگرام', url: 'https://t.me/s/JournalistsClub1', adapter: 'telegram', collection: 'feed' },
  rss('bloomberg-markets', 'bloomberg', 'بازارها', 'https://www.bloomberg.com/feeds/markets/news.rss', 'economy'),
  ...['middle-east-and-africa', 'international', 'finance-and-economics'].map((section, index) =>
    rss('economist-' + section, 'economist', ['خاورمیانه و آفریقا', 'بین‌الملل', 'اقتصاد و مالی'][index], 'https://www.economist.com/' + section + '/rss.xml', index === 2 ? 'economy' : undefined)),
  ...['bloomberg', 'economist', 'cnbc', 'reuters'].map(sourceId => ({
    id: sourceId + '-google', sourceId, label: 'سرخط‌ها از Google News', adapter: 'google',
    url: google('site:' + new URL(sources.find(source => source.id === sourceId)!.site).hostname.replace(/^www\./, '') + ' (' + iranQuery + ')'), collection: 'feed',
  })),
  { id: 'google-iran', sourceId: 'google-iran', label: 'رسانه‌های دیگر درباره ایران', url: google(iranQuery), adapter: 'google', collection: 'discovery' },
  ...worldRegions.map(region => ({
    id: 'world-' + region, sourceId: 'google-world', label: 'سرخط جهان · ' + region, adapter: 'google', collection: 'world:' + region,
    url: 'https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-' + region + '&gl=' + region + '&ceid=' + region + ':en',
  })),
  ...regions.map(region => ({
    id: 'trends-' + region, sourceId: 'google-trends', label: 'جستجوهای داغ · ' + region, adapter: 'trends', collection: region,
    url: 'https://trends.google.com/trending/rss?geo=' + region,
  })),
];
