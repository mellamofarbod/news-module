import {
  ArrowDownLeft, ArrowLeft, ArrowUpLeft, Bookmark, Check, CircleDot, Clipboard, Clock3, Columns2, Ellipsis,
  ExternalLink, Eye, FileText, History, Languages, Link2, MapPin, Network, Sparkles, Zap,
} from 'lucide-react';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { NewsEvent, Report, ReportDetail } from '@newsroom/shared';
import { useNewsMutation, useNewsQuery } from './api';
import { Button, datetime, Empty, evidenceLabel, IconButton, Modal, number, Select, useWorkspace, Waiting } from './core';
import { SourceMark, sourceName } from './source-navigation';

type ReaderTab = 'text' | 'lineage' | 'compare' | 'revisions';
const LineageGraph = lazy(() => import('./lineage-graph'));

const articleText = (report: Report) => report.text || report.summary;
const safeLink = (url: string) => /^https?:\/\//i.test(url);
function copyFromSelection(text: string) {
  const active = document.activeElement;
  const input = document.createElement('textarea');
  input.value = text;
  input.readOnly = true;
  input.tabIndex = -1;
  input.style.position = 'fixed';
  input.style.opacity = '0';
  const container = active?.closest('[role="menu"], [role="dialog"]') ?? document.body;
  container.append(input);
  try {
    input.focus();
    input.select();
    return document.execCommand('copy');
  } finally {
    input.remove();
    if (active instanceof HTMLElement) active.focus();
  }
}

export async function clipboard(text: string, notify: (message: string) => void) {
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(text);
    else if (!copyFromSelection(text)) throw new Error('Clipboard unavailable');
    notify('کپی شد');
  } catch {
    notify('دسترسی به حافظه موقت ممکن نشد');
  }
}

export function ReportReader({ report, onEvent, onOpen, onGenerate, onState, stateError, ai }: {
  report: ReportDetail; onEvent: (id: string) => void; onOpen: (item: Report) => void; onGenerate: () => void;
  onState: (value: { bookmarked?: boolean; read?: boolean; breaking?: boolean }) => void;
  stateError?: string; ai: boolean;
}) {
  const [tab, setTab] = useState<ReaderTab>('text');
  const [imageLoaded, setImageLoaded] = useState(false);
  const composing = useWorkspace(state => Boolean(state.composition));
  const notify = useWorkspace(state => state.notify);
  const translate = useNewsMutation<{ translation: string }, undefined>('/reports/' + report.id + '/translate');
  const translation = translate.data?.translation ?? report.translation;
  const tabs = [
    { id: 'text', label: 'متن خبر', icon: FileText }, { id: 'lineage', label: 'ریشه‌یابی', icon: Network },
    { id: 'compare', label: 'مقایسه', icon: Columns2 }, { id: 'revisions', label: 'تاریخچه', icon: History },
  ] as const;

  return <div className="reader">
    <div className="reader-toolbar">
      <div className="reader-tablist" role="tablist" aria-label="جزئیات مطلب">{tabs.map(item =>
        <button className={tab === item.id ? 'active' : ''} role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} key={item.id}><item.icon size={16} />{item.label}</button>)}</div>
      <div className="reader-actions">
        <IconButton label={report.bookmarked ? 'حذف نشان مطلب' : 'نشان‌کردن مطلب'} className={report.bookmarked ? 'marked' : ''} onClick={() => onState({ bookmarked: !report.bookmarked })}><Bookmark size={18} fill={report.bookmarked ? 'currentColor' : 'none'} /></IconButton>
        <Dropdown.Root dir="rtl">
          <Dropdown.Trigger asChild><IconButton label="اقدام‌های مطلب"><Ellipsis size={20} /></IconButton></Dropdown.Trigger>
          <Dropdown.Portal><Dropdown.Content className="dropdown" sideOffset={8} align="end">
            <Dropdown.Item onSelect={() => onState({ read: !report.read })}><CircleDot size={16} />{report.read ? 'علامت‌گذاری به عنوان خوانده‌نشده' : 'علامت‌گذاری به عنوان خوانده‌شده'}</Dropdown.Item>
            <Dropdown.Item onSelect={() => onState({ breaking: !report.breaking })}><Zap size={16} />{report.breaking ? 'برداشتن وضعیت فوری' : 'علامت‌گذاری به عنوان فوری'}</Dropdown.Item>
            <Dropdown.Separator />
            <Dropdown.Item onSelect={() => clipboard(report.url, notify)}><Link2 size={16} />کپی پیوند</Dropdown.Item>
            <Dropdown.Item onSelect={() => clipboard(report.title + '\n\n' + articleText(report), notify)}><Clipboard size={16} />کپی متن خبر</Dropdown.Item>
            <Dropdown.Item onSelect={onGenerate}><Sparkles size={16} />نگارش از این مطلب</Dropdown.Item>
          </Dropdown.Content></Dropdown.Portal>
        </Dropdown.Root>
      </div>
    </div>
    <div className="reader-scroll" role="tabpanel">
      {stateError && <p className="error-text reader-message">{stateError}</p>}
      {tab === 'text' && <article className="article">
        <div className="article-meta">
          <SourceMark source={report.source} />
          <div className="article-byline"><b dir="auto">{sourceName(report.source)}</b><span><Clock3 size={13} />{datetime(report.publishedAt)}{report.via !== 'RSS' && <> · <bdi>{report.via}</bdi></>}
            {report.engagementViews !== null && report.engagementViews !== undefined && <><Eye size={13} />{number(report.engagementViews)} بازدید</>}</span></div>
          <div className="article-badges">{report.breaking && <span className="badge urgent"><Zap size={13} fill="currentColor" />فوری</span>}
            {report.sections.some(section => /^(economy|اقتصاد|اقتصادی)$/i.test(section)) && <span className="badge neutral">اقتصاد</span>}
            {report.demo && <span className="badge neutral">نمایشی</span>}
          </div>
        </div>
        <h2 dir="auto">{report.title}</h2>
        {translation && <p className="translation" dir="rtl"><Languages size={17} />{translation}</p>}
        {report.summary && report.summary !== report.title && <p className="article-lead" dir="auto">{report.summary}</p>}
        <div className="article-links">
          {safeLink(report.url) && <a className="button button-default" href={report.url} target="_blank" rel="noreferrer">مشاهده منبع<ArrowUpLeft size={15} /></a>}
          {report.language !== 'fa' && !translation && <Button onClick={() => translate.mutate(undefined)} disabled={!ai || translate.isPending} title={ai ? undefined : 'ارائه‌دهنده هوش مصنوعی را در تنظیمات فعال کنید'}><Languages size={15} />{translate.isPending ? 'در حال ترجمه…' : 'ترجمه تیتر'}</Button>}
          <Button variant="ghost" onClick={onGenerate}><Sparkles size={15} />{composing ? 'افزودن به خبر در حال نگارش' : 'ایجاد خبر از این مطلب'}</Button>
        </div>
        {translate.isError && <p className="error-text">{translate.error.message}</p>}
        {report.imageUrl && <figure hidden={!imageLoaded} className="article-image"><img src={report.imageUrl} alt={report.demo ? 'نمای شهر تهران' : ''} onLoad={() => setImageLoaded(true)} onError={() => setImageLoaded(false)} referrerPolicy="no-referrer" />
          {report.demo && <figcaption>نمای تهران · <a href="https://commons.wikimedia.org/wiki/File:North_of_Tehran_Skyline_view.jpg" target="_blank" rel="noreferrer">Ninara / Wikimedia Commons / CC BY-SA 3.0</a></figcaption>}</figure>}
        {report.access !== 'TEXT' && <div className="article-note"><FileText size={16} />{report.access === 'HEADLINE' ? 'این خوراک فقط تیتر را ارائه کرده است.' : 'این خوراک خلاصه مطلب را ارائه کرده است.'}</div>}
        {report.text && report.text !== report.summary && <div className="article-body" dir="auto">{report.text.split(/\n{2,}/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>}
        {report.forwardLabel && <div className="article-note"><Link2 size={17} /><span>{report.forwardLabel}</span>{report.forwardUrl && safeLink(report.forwardUrl) && <a href={report.forwardUrl} target="_blank" rel="noreferrer">پیوند بازنشر <ExternalLink size={13} /></a>}</div>}
        {report.media.filter(url => url !== report.imageUrl && safeLink(url)).length > 0 && <div className="article-media"><b>رسانه‌های پیوست</b>{report.media.filter(url => url !== report.imageUrl && safeLink(url)).map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer">پیوست {number(index + 1)} <ExternalLink size={13} /></a>)}</div>}
        <div className="article-facts"><span>دریافت در اتاق خبر</span><b>{datetime(report.observedAt)}</b></div>
        {report.event && report.event.count > 1 && <section className="related"><div className="section-title"><h3>رویداد مرتبط</h3><Button variant="ghost" onClick={() => onEvent(report.event!.id)}>مشاهده رویداد<ArrowLeft size={15} /></Button></div>
          <button className="related-event" onClick={() => onEvent(report.event!.id)}><span className="event-icon"><Network size={19} /></span><span><b dir="auto">{report.event.title}</b><small>{number(report.event.count)} مطلب از {number(report.event.sources)} منبع</small></span><ArrowLeft size={17} /></button>
        </section>}
      </article>}
      {tab === 'lineage' && <div className="reader-inner"><Lineage event={report.event} onOpen={onOpen} individual={report} /></div>}
      {tab === 'compare' && <div className="reader-inner"><Comparison reports={report.event?.reports ?? [report]} initial={report.id} /></div>}
      {tab === 'revisions' && <div className="reader-inner"><h3>تغییرات مشاهده‌شده</h3>
        {report.revisions.length ? <div className="revision-list">{report.revisions.map(revision => <details key={revision.id}><summary><History size={17} /><b dir="auto">{revision.title}</b><time>{datetime(revision.observedAt)}</time></summary><p dir="auto">{revision.text || revision.summary || revision.title}</p></details>)}</div>
          : <Empty icon={<History size={24} />} title="تغییری ثبت نشده است" description="نسخه‌های قبلی متن یا تیتر پس از دریافت تغییر در اینجا قرار می‌گیرند." />}
      </div>}
    </div>
  </div>;
}

export function EventView({ event, openReport, onGenerate }: { event: NewsEvent; openReport: (report: Report) => void; onGenerate: (ids: string[]) => void }) {
  const [tab, setTab] = useState<'lineage' | 'compare'>('lineage');
  const [correct, setCorrect] = useState(false);
  return <div className="reader event-reader">
    <div className="reader-toolbar"><div className="reader-tablist" role="tablist" aria-label="جزئیات رویداد">
      <button role="tab" aria-selected={tab === 'lineage'} className={tab === 'lineage' ? 'active' : ''} onClick={() => setTab('lineage')}><Network size={16} />ریشه‌یابی</button>
      <button role="tab" aria-selected={tab === 'compare'} className={tab === 'compare' ? 'active' : ''} onClick={() => setTab('compare')}><Columns2 size={16} />مقایسه روایت‌ها</button>
    </div><Button variant="ghost" onClick={() => setCorrect(true)}>اصلاح گروه‌بندی</Button></div>
    <div className="reader-scroll" role="tabpanel"><div className="reader-inner">
      <div className="event-heading"><span className="badge neutral"><Network size={14} />رویداد</span><h2 dir="auto">{event.title}</h2>
        {event.subtitle && <p>{event.subtitle}</p>}
        <div className="event-meta"><span>{number(event.count)} مطلب · {number(event.sources)} منبع</span>
          <Button variant="primary" onClick={() => onGenerate(event.reports.slice(0, 12).map(report => report.id))}><Sparkles size={15} />نگارش از رویداد</Button></div>
      </div>
      {tab === 'lineage' ? <Lineage event={event} onOpen={openReport} /> : <Comparison reports={event.reports} />}
    </div></div>
    <EventCorrection key={event.id} event={event} open={correct} setOpen={setCorrect} />
  </div>;
}

function EventCorrection({ event, open, setOpen }: { event: NewsEvent; open: boolean; setOpen: (value: boolean) => void }) {
  const other = useNewsQuery<NewsEvent[]>('/events', 'events/', open);
  const [title, setTitle] = useState(event.title);
  const [method, setMethod] = useState('edit');
  const [next, setNext] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const notify = useWorkspace(state => state.notify);
  const mutation = useNewsMutation<NewsEvent, { title: string; reportIds: string[]; eventId?: string; mergeIds?: string[] }>('/events');
  useEffect(() => { if (open) { setTitle(event.title); setIds([]); setMethod('edit'); setNext(''); mutation.reset(); } }, [open, event.title]);
  return <Modal open={open} onOpenChange={setOpen} title="اصلاح گروه‌بندی رویداد">
    <form className="form-stack" onSubmit={submit => {
      submit.preventDefault();
      const value = { title: title.trim(), reportIds: method === 'split' ? ids : event.reports.map(report => report.id).slice(0, 200),
        eventId: method === 'split' ? undefined : event.id, mergeIds: method === 'merge' ? [next] : undefined };
      mutation.mutate(value, { onSuccess: () => { setOpen(false); notify('گروه‌بندی به‌روز شد'); } });
    }}>
      <label>اقدام<Select value={method} onChange={change => setMethod(change.target.value)}><option value="edit">ویرایش عنوان</option><option value="merge">ادغام با رویداد دیگر</option><option value="split">جداکردن مطالب</option></Select></label>
      <label>{method === 'split' ? 'عنوان رویداد تازه' : 'عنوان رویداد'}<input value={title} onChange={change => setTitle(change.target.value)} required maxLength={500} /></label>
      {method === 'merge' && <label>رویداد دیگر<Select value={next} onChange={change => setNext(change.target.value)} required><option value="">انتخاب…</option>{other.data?.filter(item => item.id !== event.id).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</Select></label>}
      {method === 'split' && <div className="selection-checklist">{event.reports.map(report => <label key={report.id}><input type="checkbox" checked={ids.includes(report.id)} onChange={() => setIds(current => current.includes(report.id) ? current.filter(id => id !== report.id) : [...current, report.id])} /><span dir="auto">{report.title}</span></label>)}</div>}
      {mutation.isError && <p className="error-text">{mutation.error.message}</p>}
      <div className="dialog-actions"><Button variant="primary" type="submit" disabled={mutation.isPending || method === 'merge' && !next || method === 'split' && (!ids.length || ids.length === event.reports.length)}>ذخیره تغییرات</Button></div>
    </form>
  </Modal>;
}

function Lineage({ event, onOpen, individual }: { event: NewsEvent | null; onOpen: (report: Report) => void; individual?: Report }) {
  const [graph, setGraph] = useState(false);
  const reports = event?.reports ?? (individual ? [individual] : []);
  const earliest = reports.find(report => report.publishedAt);
  const localIds = new Set(reports.map(report => report.id));
  const edges = event?.evidence.filter(item => localIds.has(item.fromId) && localIds.has(item.toId)) ?? [];
  return <div className="lineage">
    <div className="section-title"><div><h3>مسیر انتشار</h3><p>زمان ثبت‌شده و شواهد ارتباط گزارش‌ها</p></div><div className="segmented">
      <button className={!graph ? 'active' : ''} onClick={() => setGraph(false)}><Clock3 size={15} />خط زمانی</button>
      <button className={graph ? 'active' : ''} onClick={() => setGraph(true)}><Network size={15} />شبکه</button>
    </div></div>
    {earliest && <div className="lineage-origin"><MapPin size={19} /><div><b>نخستین انتشار مشاهده‌شده</b><span>{earliest.source.name} · {datetime(earliest.publishedAt)}</span><small>منشأ اولیه خبر در داده‌های فعلی قطعی نیست.</small></div></div>}
    {graph ? <Suspense fallback={<Waiting compact />}><LineageGraph reports={reports} evidence={edges} onOpen={onOpen} /></Suspense> :
      <div className="timeline">{reports.map(item => <div className="timeline-row" key={item.id}>
        <SourceMark source={item.source} size="small" /><button onClick={() => onOpen(item)}><b dir="auto">{item.title}</b><small dir="auto">{item.source.name} · {datetime(item.publishedAt)}</small></button>
        {edges.filter(edge => edge.fromId === item.id).slice(0, 2).map(edge => <span title={edge.explanation} className="badge neutral" key={edge.id}>{evidenceLabel[edge.kind]}</span>)}
      </div>)}</div>}
    {individual?.forwardLabel && <div className="article-note"><Link2 size={16} />{individual.forwardUrl && safeLink(individual.forwardUrl) ? <a href={individual.forwardUrl} target="_blank" rel="noreferrer">{individual.forwardLabel}</a> : individual.forwardLabel}</div>}
    {event?.evidence.some(item => !localIds.has(item.fromId) || !localIds.has(item.toId)) && <p className="muted">برخی پیوندها به گزارش‌های خارج از این رویداد اشاره دارند.</p>}
  </div>;
}

const comparisonText = (report: Report) => (articleText(report) || report.title).slice(0, 12_000);
const compareWords = (value: string) => new Set(value.toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').match(/[\p{L}\p{N}]+/gu));
function Comparison({ reports, initial }: { reports: Report[]; initial?: string }) {
  const [ids, setIds] = useState<[string, string]>([initial ?? reports[0]?.id ?? '', reports.find(report => report.id !== (initial ?? reports[0]?.id))?.id ?? '']);
  if (reports.length < 2) return <Empty icon={<Columns2 size={24} />} title="گزارش دیگری برای مقایسه موجود نیست" description="مطالب مرتبط را در یک رویداد گروه‌بندی کنید." />;
  const selected = ids.map(id => reports.find(report => report.id === id));
  return <div className="comparison"><div className="section-title"><div><h3>مقایسه روایت‌ها</h3><p>واژه‌های متفاوت در دو متن برجسته می‌شوند.</p></div></div>
    <div className="compare-grid">{selected.map((report, index) => {
      const other = selected[1 - index];
      const words = compareWords(other ? comparisonText(other) : '');
      return <section key={index}><Select aria-label={index === 0 ? 'گزارش اول' : 'گزارش دوم'} value={ids[index]}
        onChange={event => setIds(index === 0 ? [event.target.value, ids[1]] : [ids[0], event.target.value])}>
        {reports.map(item => <option key={item.id} value={item.id} disabled={ids[1 - index] === item.id}>{item.source.name} · {item.title}</option>)}
      </Select>{report && <><h4 dir="auto">{report.title}</h4><p dir="auto">{comparisonText(report).split(/([\p{L}\p{N}]+)/gu).map((word, position) => position % 2 && word.length > 1 && ![...compareWords(word)].some(value => words.has(value)) ? <mark key={position}>{word}</mark> : word)}</p></>}</section>;
    })}</div>
  </div>;
}
