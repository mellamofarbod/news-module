import { useState } from 'react';
import { ChevronDown, Radio, Globe2, Send } from 'lucide-react';
import type { NewsSource } from '@newsroom/shared';
import { datetime, number } from './core';
import type { WorkspaceSearch } from './main';

export const categories = [
  { kind: 'LOCAL', name: 'داخلی', icon: Radio },
  { kind: 'SOCIAL', name: 'شبکه‌های اجتماعی', icon: Send },
  { kind: 'INTERNATIONAL', name: 'بین‌المللی', icon: Globe2 },
] as const;
const brands: Record<string, [string, string, string]> = {
  irna: ['ایرنا', 'ایرنا', '#175997'], isna: ['ایسنا', 'ایسنا', '#245eb6'], tasnim: ['تسنیم', 'ت', '#b13931'],
  ecoiran: ['اکوایران', 'اکو', '#117c96'], journalists: ['باشگاه روزنامه‌نگاران', 'ب', '#5263aa'],
  bloomberg: ['Bloomberg', 'B', '#1c2332'], economist: ['The Economist', 'E', '#d22d31'],
  cnbc: ['CNBC', 'C', '#564992'], reuters: ['Reuters', 'R', '#dc5a11'],
};
export const sourceName = (source: NewsSource) => brands[source.id]?.[0] ?? source.name;
export function SourceMark({ source, size = 'normal' }: { source: NewsSource; size?: 'normal' | 'small' }) {
  const brand = brands[source.id];
  return <span className={'source-mark source-' + source.color + ' source-size-' + size + ' mark-' + source.id}
    style={brand ? { backgroundColor: brand[2], color: 'white' } : undefined} aria-hidden="true">{brand?.[1] ?? source.name.slice(0, 1)}</span>;
}

export function health(source: NewsSource) {
  const monitored = source.endpoints?.filter(e => e.enabled) ?? [];
  const latest = (key: 'lastSuccess' | 'lastAttempt') => monitored.flatMap(e => e[key] ? [e[key]] : []).sort().at(-1) ?? null;
  const successes = monitored.filter(e => e.health === 'OK' && e.lastSuccess && Date.now() - Date.parse(e.lastSuccess) < 15 * 60_000);
  const state = !source.enabled || !monitored.length ? 'off' : monitored.every(e => e.health === 'DEMO') ? 'demo'
    : successes.length === monitored.length ? 'ok' : successes.length ? 'partial'
    : monitored.every(e => e.health === 'ERROR') ? 'error' : latest('lastAttempt') ? 'stale' : 'pending';
  const label = { off: 'متوقف', demo: 'نمایشی', ok: 'فعال', partial: 'پوشش ناقص', error: 'خطا در دریافت', stale: 'دریافت با تأخیر', pending: 'در انتظار بررسی' }[state];
  return { state, label, success: latest('lastSuccess'), attempt: latest('lastAttempt') };
}
export function HealthDetails({ source }: { source: NewsSource }) {
  const status = health(source);
  return <dl className="source-stats">
    <div><dt>وضعیت دریافت</dt><dd>{status.label}</dd></div>
    <div><dt>آخرین بررسی</dt><dd>{datetime(status.attempt)}</dd></div>
    <div><dt>آخرین دریافت موفق</dt><dd>{datetime(status.success)}</dd></div>
    <div><dt>آخرین انتشار</dt><dd>{datetime(source.activity?.latest ?? null)}</dd></div>
    <div><dt>مطالب امروز</dt><dd>{number(source.activity?.today ?? 0)}</dd></div>
    <div><dt>خوانده‌نشده</dt><dd>{number(source.activity?.unread ?? 0)}</dd></div>
  </dl>;
}

export function SourceNavigation({ sources, search, open }: {
  sources: NewsSource[]; search: WorkspaceSearch; open: (filters: WorkspaceSearch) => void;
}) {
  const [closed, setClosed] = useState<string[]>([]);
  const [hover, setHover] = useState<{ id: string; left: number; top: number }>();
  const hovered = sources.find(s => s.id === hover?.id);
  return <>
    {categories.map(({ kind, name, icon: Icon }) => <section key={kind} className="wire-group">
      <div className="wire-caption">
        <button className={search.kind === kind ? 'active' : ''} onClick={() => open({ kind })}><Icon size={14} />{name}</button>
        <button aria-label={'باز و بسته کردن ' + name} aria-expanded={!closed.includes(kind)}
          onClick={() => setClosed(previous => previous.includes(kind) ? previous.filter(v => v !== kind) : [...previous, kind])}>
          <ChevronDown size={14} /></button>
      </div>
      {!closed.includes(kind) && sources.filter(source => source.kind === kind && brands[source.id]).map(source => {
        const status = health(source);
        const active = search.source === source.id;
        const show = (node: HTMLElement) => {
          const box = node.getBoundingClientRect();
          setHover({ id: source.id, left: box.left - 238, top: Math.max(8, Math.min(box.top, innerHeight - 232)) });
        };
        return <button key={source.id} className={'sub-link wire-source ' + (active ? 'active' : '')} aria-current={active ? 'page' : undefined}
          aria-label={sourceName(source)} onClick={() => { setHover(undefined); open({ source: source.id }); }}
          onMouseEnter={e => show(e.currentTarget)} onMouseLeave={() => setHover(undefined)}
          onFocus={e => show(e.currentTarget)} onBlur={() => setHover(undefined)}>
          <span className="wire-avatar"><SourceMark source={source} size="small" /><i className={'health-dot ' + status.state} aria-label={status.label} /></span>
          <bdi>{sourceName(source)}</bdi>
          {!!source.activity?.unread && <small>{number(source.activity.unread)}</small>}
        </button>;
      })}
    </section>)}
    {hover && hovered && <div role="tooltip" className="health-pop" style={{ top: hover.top, left: hover.left }}>
      <strong>{sourceName(hovered)}</strong><HealthDetails source={hovered} />
    </div>}
  </>;
}
