import {
  Activity, ArrowLeft, ArrowUpLeft, Bell, Bookmark, Check, CircleHelp, Database, Download, Eye, FilePenLine, Globe2, Image,
  Link2, Newspaper, Plus, Radio, RefreshCw, Search, Settings, Sparkles, TrendingUp, Trash2, Zap,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import type { Draft, DraftText, Intel, IntelRow, NewsSource, NewsTab, Preferences, Report, ReportDetail, ReportPage, SavedSearch, SourceGroup, Trend, Watch } from '@newsroom/shared';
import { useNewsMutation, useNewsQuery, useStatus, withQuery } from './api';
import { Button, datetime, downloadText, Empty, Failure, IconButton, labelKind, labelRegion, Modal, number, Select, useWorkspace, Waiting } from './core';
import type { WorkspaceSearch } from './main';
import { ReportReader } from './reader';
import { ArticlePreview, ImageEditor, useDraftImage, type DraftEdit } from './draft-image';
import { FeedItem, SourceMark, type OnNews } from './workspace';

const CoverageChart = lazy(() => import('./coverage-chart'));
const DraftEditor = lazy(() => import('./draft-editor'));

function Page({ title, description, action, children }: { title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return <div className="page-scroll"><div className="wide-page">
    <header className="page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</header>
    {children}
  </div></div>;
}

function Card({ title, icon, action, children }: { title: string; icon?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return <section className="card"><header className="card-heading"><h2>{icon}{title}</h2>{action}</header>{children}</section>;
}

function Result<T>({ query, children }: { query: { data?: T; isPending: boolean; isError: boolean; error: Error | null; refetch: () => unknown }; children: (data: T) => ReactNode }) {
  return query.isPending ? <Waiting compact /> : query.isError ? <Failure error={query.error} retry={query.refetch} /> : query.data !== undefined ? <>{children(query.data)}</> : null;
}

export function IntelWorkspace({ onNews }: { onNews: OnNews }) {
  const [hours, setHours] = useState(6);
  const query = useNewsQuery<Intel>('/intel?hours=' + hours, 'intel/' + hours, true, 45_000);
  const watches = useNewsQuery<Watch[]>('/watches');
  const status = useStatus();
  const openEvent = (event: string) => onNews({ view: 'events', event });
  const openReport = (report: Report) => onNews({ report: report.id });
  return <Page title="رصد هوشمند" description="تغییرات پوشش و خبرهای فوری در منابع تحت پایش."
    action={<div className="segmented">{[1, 6, 24].map(value => <button key={value} className={hours === value ? 'active' : ''} onClick={() => setHours(value)}>{number(value)} ساعت</button>)}</div>}>
    <div className="stats-grid">
      <div><span className="tile-icon"><Newspaper size={19} /></span><small>مطالب دریافت‌شده</small><b>{number(status.data?.counts.news ?? 0)}</b></div>
      <div><span className="tile-icon red"><Zap size={19} /></span><small>خبرهای فوری</small><b>{number(status.data?.counts.breaking ?? 0)}</b></div>
      <div><span className="tile-icon green"><Bell size={19} /></span><small>رصدهای فعال</small><b>{number(watches.data?.length ?? 0)}</b></div>
    </div>
    <Result query={query}>{intel => <>
      <Card title="پوشش رسانه‌ای" icon={<Activity size={19} />}>
        <Suspense fallback={<Waiting compact />}><CoverageChart history={intel.history} /></Suspense>
      </Card>
      <div className="card-grid">
        <Card title="در حال رشد" icon={<TrendingUp size={19} />}><IntelRows rows={intel.trending} open={openEvent} /></Card>
        <Card title="پربازتاب‌ترین" icon={<Radio size={19} />}><IntelRows rows={intel.covered} open={openEvent} /></Card>
        <Card title="رویدادهای نوظهور" icon={<Activity size={19} />}><IntelRows rows={intel.emerging} open={openEvent} /></Card>
        <Card title="اخبار فوری" icon={<Zap size={19} />}>{intel.breaking.length ? intel.breaking.map(report => <FeedItem key={report.id} report={report} open={() => openReport(report)} active={false} compact />) : <Empty title="در این بازه خبر فوری ثبت نشده است" />}</Card>
      </div>
    </>}</Result>
    <Card title="تحت نظر" icon={<Bell size={19} />} action={<Button variant="ghost" onClick={() => onNews({ view: 'watches' })}>مدیریت رصدها<ArrowLeft size={15} /></Button>}>
      <Result query={watches}>{items => items.length ? <div className="simple-list">{items.map(item => <div key={item.id}><strong>{item.title}</strong><span>{item.terms.join('، ')}</span></div>)}</div> : <Empty title="رصد فعالی ندارید" />}</Result>
    </Card>
  </Page>;
}

function IntelRows({ rows, open }: { rows: IntelRow[]; open: (id: string) => void }) {
  if (!rows.length) return <Empty title="در این بازه داده‌ای ثبت نشده است" />;
  return <div className="intel-rows">{rows.map(row => <button key={row.id} onClick={() => open(row.id)}>
    <span><b dir="auto">{row.title}</b><small>{number(row.current)} مطلب · {number(row.sources)} منبع{row.duplicates > 0 && ' · ' + number(row.duplicates) + ' تکرار احتمالی'}</small></span>
    <span className="spark-bars" aria-hidden="true">{row.history.map((value, index) => <i key={index} style={{ height: (5 + value / Math.max(1, ...row.history) * 20) + 'px' }} />)}</span>
    <ArrowLeft size={16} />
  </button>)}</div>;
}

export function WorldWorkspace({ view, search, onNews }: { view: 'world' | 'discovery'; search: WorkspaceSearch; onNews: OnNews }) {
  const [region, setRegion] = useState('US');
  const [trendRegion, setTrendRegion] = useState('IR');
  const [onlyIran, setOnlyIran] = useState(false);
  const collection = view === 'world' ? 'world:' + region : 'discovery';
  const [pages, setPages] = useState<Report[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const query = useNewsQuery<ReportPage>(withQuery('/reports', { region: collection, cursor }), 'world/' + collection + '/' + cursor, true, !cursor ? 45_000 : undefined);
  const trends = useNewsQuery<Trend[]>(withQuery('/trends', { region: trendRegion, iran: onlyIran }), 'trends/' + trendRegion + '/' + onlyIran, view === 'world', 60_000);
  const current = useNewsQuery<ReportDetail>('/reports/' + search.report, 'report/' + search.report, Boolean(search.report));
  const status = useStatus();
  const patch = useNewsMutation<Report, { id: string; read?: boolean; bookmarked?: boolean; breaking?: boolean }>(
    value => '/reports/' + value.id, 'PATCH', ({ id: _id, ...body }) => body,
  );
  const setSelection = useWorkspace(state => state.setSelection);
  useEffect(() => {
    if (query.data) { const data = query.data; setPages(previous => cursor ? [...new Map([...previous, ...data.items].map(item => [item.id, item])).values()] : data.items); setNextCursor(data.next); }
  }, [query.data, cursor]);

  function open(item: Report) {
    onNews({ ...search, view, report: item.id });
    if (!item.read) patch.mutate({ id: item.id, read: true });
  }

  return <Page title={view === 'world' ? 'نمای جهان' : 'ایران در جهان'}
    description={view === 'world' ? 'سرخط‌های بین‌المللی و جستجوهای داغ، به تفکیک منطقه.' : 'گزارش‌های مرتبط با ایران از دیگر رسانه‌ها در Google News.'}
    action={view === 'discovery' && <Button onClick={() => onNews({ kind: 'INTERNATIONAL' })}><Globe2 size={17} />چهار رسانه منتخب</Button>}>
    <div className={view === 'world' ? 'card-grid world-grid' : 'wide-single'}>
      <Card title={view === 'world' ? 'سرخط جهان' : 'کشف پوشش بین‌المللی'} icon={<Globe2 size={18} />}
        action={view === 'world' && <Select aria-label="ویرایش منطقه‌ای Google News" value={region} onChange={event => { setPages([]); setCursor(null); setNextCursor(null); setRegion(event.target.value); }}>
          {['US', 'GB', 'AE'].map(value => <option key={value} value={value}>{labelRegion[value]}</option>)}
        </Select>}>
        {!pages.length ? <Result query={query}>{data => data.items.length
          ? data.items.map(item => <FeedItem key={item.id} report={item} active={search.report === item.id} open={() => open(item)} compact />)
          : <Empty title="سرخطی در دسترس نیست" description="زمان دریافت و وضعیت Google News را در منابع بررسی کنید." />}</Result>
          : pages.map(item => <FeedItem key={item.id} report={item} active={search.report === item.id} open={() => open(item)} compact />)}
        {nextCursor && <div className="feed-more"><Button disabled={query.isFetching} onClick={() => setCursor(nextCursor)}>مطالب بیشتر</Button></div>}
      </Card>
      {view === 'world' && <Card title="جستجوهای داغ" icon={<TrendingUp size={18} />} action={<Select aria-label="منطقه Google Trends" value={trendRegion} onChange={event => setTrendRegion(event.target.value)}>
        {Object.entries(labelRegion).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
      </Select>}>
        <div className="section-controls"><label className="check"><input type="checkbox" checked={onlyIran} onChange={event => setOnlyIran(event.target.checked)} />فقط مرتبط با ایران</label><small>Google Trends · جستجوهای روبه‌رشد</small></div>
        <Result query={trends}>{items => items.length ? <div className="trend-list">{items.map((item, index) => <details key={item.id}>
          <summary><span>{number(index + 1)}</span><b dir="auto">{item.term}</b>{item.volume && <small dir="ltr">{item.volume}</small>}</summary>
          <div><p>{datetime(item.publishedAt)} · {labelRegion[item.region]}</p>{item.url && <a href={item.url} target="_blank" rel="noreferrer">مشاهده در Google Trends<ArrowUpLeft size={14} /></a>}
            {item.related.map(result => <a key={result.url} href={result.url} target="_blank" rel="noreferrer" dir="auto">{result.title}<ArrowUpLeft size={14} /></a>)}</div>
        </details>)}</div> : <Empty title="جستجوی منطبق در خوراک فعلی دیده نشد" description="این خوراک مجموعه محدودی از جستجوهای روبه‌رشد را نشان می‌دهد." />}</Result>
      </Card>}
    </div>
    <Modal open={Boolean(search.report)} onOpenChange={open => { if (!open) onNews({ ...search, view, report: undefined }); }} title="مشاهده مطلب">
      <div className="modal-reader"><Result query={current}>{report => <ReportReader key={report.id} report={report}
        onEvent={event => onNews({ view: 'events', event })} onOpen={open}
        onGenerate={() => { setSelection([report.id]); onNews({ view: 'generate' }); }}
        onState={value => patch.mutate({ id: report.id, ...value })} stateError={patch.error?.message} ai={status.data?.aiConfigured ?? false} />}</Result></div>
    </Modal>
  </Page>;
}
type ManageProps = { view: NewsTab | 'settings'; sources: NewsSource[]; search: WorkspaceSearch; onNews: OnNews; changePreferences?: (input: Partial<Preferences>) => void };

export function Management({ view, sources, onNews, changePreferences }: ManageProps) {
  if (view === 'settings' || view === 'sources') return <SourceSettings settings={view === 'settings'} sources={sources} onNews={onNews} changePreferences={changePreferences} />;
  return <PersonalLists view={view} sources={sources} onNews={onNews} />;
}

function SourceSettings({ settings, sources, onNews, changePreferences }: { settings: boolean; sources: NewsSource[]; onNews: OnNews; changePreferences?: (input: Partial<Preferences>) => void }) {
  const status = useStatus();
  const preferences = useNewsQuery<Preferences & { keywords: string[] }>('/preferences');
  const display = useWorkspace(state => state.preferences);
  const notify = useWorkspace(state => state.notify);
  const [input, setInput] = useState('');
  const patch = useNewsMutation<unknown, { keywords: string[] }>('/preferences', 'PATCH');
  const toggle = useNewsMutation<unknown, { resource: 'sources' | 'endpoints'; id: string; enabled: boolean }>(
    item => '/' + item.resource + '/' + item.id, 'PATCH', item => ({ enabled: item.enabled }),
  );
  const refresh = useNewsMutation<{ running: boolean }, undefined>('/refresh');
  useEffect(() => { if (preferences.data?.keywords) setInput(preferences.data.keywords.join('، ')); }, [preferences.data?.keywords]);
  return <Page title={settings ? 'تنظیمات' : 'مدیریت منابع'} description={settings ? 'نمای کار، منابع و وضعیت اتصال هوش مصنوعی.' : 'خوراک‌ها، بخش‌های فعال و آخرین وضعیت دریافت.'}
    action={<Button onClick={() => refresh.mutate(undefined, { onSuccess: () => notify('وضعیت اتصال منابع در حال به‌روزرسانی است') })}
      disabled={refresh.isPending || status.data?.running || status.data?.mode === 'demo'}><RefreshCw size={16} className={status.data?.running ? 'spin' : ''} />بررسی منابع</Button>}>
    {settings && <div className="card-grid">
      <Card title="ظاهر و چیدمان" icon={<Settings size={18} />}><div className="settings-content">
        <label>تراکم جریان خبر<Select value={display.density} onChange={event => changePreferences?.({ density: event.target.value as Preferences['density'] })}>
          <option value="comfortable">باز</option><option value="compact">فشرده</option></Select></label>
        <label className="check"><input type="checkbox" checked={display.navCollapsed} onChange={event => changePreferences?.({ navCollapsed: event.target.checked })} />جمع‌کردن ناوبری اخبار</label>
        <label>عرض فهرست · {number(display.feedWidth)} پیکسل<input type="range" min={300} max={520} value={display.feedWidth} onChange={event => changePreferences?.({ feedWidth: Number(event.target.value) })} /></label>
      </div></Card>
      <Card title="اتصال هوش مصنوعی" icon={<Sparkles size={18} />}><div className="settings-content">
        <span className={'badge ' + (status.data?.aiConfigured ? 'ok' : 'neutral')}>{status.data?.aiConfigured ? 'پیکربندی شده' : 'در انتظار پیکربندی'}</span>
        <p>ارائه‌دهنده سازگار با OpenAI از طریق متغیرهای محیطی سرور تنظیم می‌شود.</p>
        <code dir="ltr">AI_BASE_URL · AI_API_KEY · AI_MODEL</code>
      </div></Card>
    </div>}
    {settings && <Card title="تصویر اصلی خبر" icon={<Image size={18} />}>
      <div className="settings-content image-settings">
        <label>مدل تصویر<Select value={display.imageModel} onChange={event => changePreferences?.({ imageModel: event.target.value as Preferences['imageModel'] })}>
          <option value="flare">Astra + Flare</option><option value="sunburst">Astra + Sunburst</option></Select></label>
        <label>سبک تصویر<Select value={display.imageStyle} onChange={event => changePreferences?.({ imageStyle: event.target.value as Preferences['imageStyle'] })}>
          <option value="editorial">تصویرسازی خبری</option><option value="conceptual">تصویرسازی مفهومی</option></Select></label>
        <label>نسبت نمایش<Select value={display.imageRatio} onChange={event => changePreferences?.({ imageRatio: event.target.value as Preferences['imageRatio'] })}>
          <option value="wide">عریض (۱۶:۹)</option><option value="square">مربع (۱:۱)</option></Select></label>
        <p className="muted">مدل جایگزین: <bdi>{display.imageModel === 'sunburst' ? 'Astra + Flare' : 'Astra + Sunburst'}</bdi> · برش تصویر فقط برای نمایش است و فایل اصلی را تغییر نمی‌دهد.</p>
      </div>
    </Card>}
    <Card title="پایش بین‌المللی ایران" icon={<Globe2 size={18} />}>
      <form className="settings-content" onSubmit={event => {
        event.preventDefault();
        patch.mutate({ keywords: input.split(/[,،\n]/).map(word => word.trim()).filter(Boolean) }, { onSuccess: () => notify('کلیدواژه‌ها ذخیره شدند') });
      }}>
        <label>کلیدواژه‌های گزارش‌های مرتبط<textarea rows={2} value={input} onChange={event => setInput(event.target.value)} required /></label>
        <p className="muted">واژه‌ها را با ویرگول جدا کنید. تغییرات در دریافت‌های بعدی اعمال می‌شوند.</p>
        {patch.isError && <p className="error-text">{patch.error.message}</p>}
        <Button type="submit" variant="primary" disabled={patch.isPending || !input.trim()}>ذخیره کلیدواژه‌ها</Button>
      </form>
    </Card>
    <Card title="منابع و خوراک‌ها" icon={<Database size={18} />} action={<Button variant="ghost" onClick={() => onNews({})}>جریان خبر<ArrowLeft size={15} /></Button>}>
      {(toggle.isError || refresh.isError) && <p className="error-text settings-content">{toggle.error?.message ?? refresh.error?.message}</p>}
      {!sources.length && <Waiting compact />}
      <div className="source-directory">{sources.filter(source => source.id !== 'manual').map(source => <details key={source.id}>
        <summary><SourceMark source={source} /><span><b dir="auto">{source.name}</b><small>{labelKind[source.kind]}</small></span>
          <span className={'badge ' + (!source.enabled ? 'neutral' : source.endpoints?.some(item => item.health === 'ERROR' && item.enabled) ? 'warn' : source.endpoints?.some(item => item.health === 'OK' && item.enabled) ? 'ok' : 'neutral')}>
            {!source.enabled ? 'غیرفعال' : source.endpoints?.some(item => item.health === 'ERROR' && item.enabled) ? 'اختلال در خوراک' :
              source.endpoints?.some(item => item.health === 'OK' && item.enabled) ? 'دریافت موفق' : status.data?.mode === 'demo' ? 'نمایشی' : 'در انتظار دریافت'}
          </span></summary>
        <div className="source-endpoints">
          <label className="check"><input type="checkbox" checked={source.enabled} disabled={toggle.isPending}
            onChange={() => toggle.mutate({ resource: 'sources', id: source.id, enabled: !source.enabled })} />فعال بودن منبع</label>
          {source.endpoints?.map(endpoint => <div className="endpoint" key={endpoint.id}>
            <label className="check"><input type="checkbox" checked={endpoint.enabled} disabled={toggle.isPending}
              onChange={() => toggle.mutate({ resource: 'endpoints', id: endpoint.id, enabled: !endpoint.enabled })} /><b>{endpoint.label}</b></label>
            <a href={endpoint.url} target="_blank" rel="noreferrer" dir="ltr">{new URL(endpoint.url).hostname}<ArrowUpLeft size={13} /></a>
            <small>{endpoint.lastSuccess ? 'آخرین موفقیت ' + datetime(endpoint.lastSuccess) : 'دریافت موفق ثبت نشده'}</small>
            {endpoint.error && endpoint.enabled && <small className="error-text" dir="auto">{endpoint.error} · {datetime(endpoint.lastAttempt)}</small>}
          </div>)}
        </div>
      </details>)}</div>
    </Card>
  </Page>;
}

function PersonalLists({ view, sources, onNews }: { view: NewsTab; sources: NewsSource[]; onNews: OnNews }) {
  const watches = view === 'watches';
  const groups = view === 'groups';
  const path = watches ? '/watches' : groups ? '/groups' : '/saved-searches';
  const heading = watches ? 'تحت نظر' : groups ? 'گروه‌های منابع' : 'جستجوهای ذخیره‌شده';
  const query = useNewsQuery<(Watch | SavedSearch | SourceGroup)[]>(path);
  const [open, setOpen] = useState(false);
  const [remove, setRemove] = useState<{ title: string; id: string }>();
  const [checked, setChecked] = useState<string[]>([]);
  const create = useNewsMutation<unknown, { title: string; sourceIds: string[]; terms?: string[] }>(path);
  const deletion = useNewsMutation<unknown, string>(id => path + '/' + id, 'DELETE', () => undefined);
  return <Page title={heading} description={watches ? 'برای مطالب جدیدی که با موضوعات شما مطابقت دارند اعلان دریافت کنید.' : undefined}
    action={watches || groups ? <Button variant="primary" onClick={() => { setChecked([]); setOpen(true); }}><Plus size={16} />{watches ? 'رصد تازه' : 'گروه تازه'}</Button> :
      <Button onClick={() => onNews({})}>جریان خبر<ArrowLeft size={15} /></Button>}>
    <Card title={heading} icon={watches ? <Bell size={18} /> : <Bookmark size={18} />}>
      <Result query={query}>{items => items.length ? <div className="personal-list">{items.map(item => <div key={item.id}>
        <div><b>{item.title}</b><small>{
          'terms' in item ? item.terms.join('، ') + ' · ' + (item.sourceIds.length ? number(item.sourceIds.length) + ' منبع' : 'همه منابع') :
            'sourceIds' in item ? number(item.sourceIds.length) + ' منبع' : item.filters.q || 'فیلترهای ذخیره‌شده'
        }</small></div>
        {'terms' in item ? <Button variant="ghost" onClick={() => onNews({ q: item.terms[0] })}>مشاهده<ArrowLeft size={15} /></Button> :
          'filters' in item ? <Button variant="ghost" onClick={() => onNews({ ...item.filters })}>اجرا<ArrowLeft size={15} /></Button> :
            <Button variant="ghost" onClick={() => onNews({ group: item.id })}>بازکردن گروه<ArrowLeft size={15} /></Button>}
        <IconButton label={'حذف ' + item.title} onClick={() => setRemove(item)}><Trash2 size={16} /></IconButton>
      </div>)}</div> : <Empty title="فهرست خالی است" description={watches ? 'یک رصد تازه بسازید و کلیدواژه‌ها را مشخص کنید.' : groups ? 'منابع را در یک گروه جمع کنید.' : 'جستجو را از بخش فیلترهای جریان خبر ذخیره کنید.'} />}</Result>
    </Card>
    <Modal open={open} onOpenChange={setOpen} title={watches ? 'رصد تازه' : 'گروه منابع'}>
      <form className="form-stack" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const terms = String(data.get('terms') || '').split(/[،,\n]/).map(term => term.trim()).filter(Boolean);
        create.mutate({ title: String(data.get('title')), sourceIds: checked, ...(watches ? { terms } : {}) }, { onSuccess: () => setOpen(false) });
      }}>
        <label>عنوان<input name="title" required maxLength={150} /></label>
        {watches && <label>کلیدواژه‌ها<input name="terms" placeholder="ارز، تنگه هرمز، نفت" required /></label>}
        <div className="selection-checklist"><span>{watches ? 'محدودکردن منابع رصد' : 'انتخاب منابع'}</span>
          {sources.filter(source => ['LOCAL', 'SOCIAL', 'INTERNATIONAL', 'MANUAL'].includes(source.kind)).map(source => <label key={source.id}>
            <input type="checkbox" checked={checked.includes(source.id)} onChange={() => setChecked(value => value.includes(source.id) ? value.filter(id => id !== source.id) : [...value, source.id])} />{source.name}
          </label>)}</div>
        {create.isError && <p className="error-text">{create.error.message}</p>}
        <div className="dialog-actions"><Button type="submit" variant="primary" disabled={create.isPending || groups && !checked.length}>ذخیره</Button></div>
      </form>
    </Modal>
    <Modal open={Boolean(remove)} onOpenChange={value => { if (!value) setRemove(undefined); }} title="حذف مورد" description={remove?.title}>
      {deletion.isError && <p className="error-text">{deletion.error.message}</p>}
      <div className="dialog-actions"><Button onClick={() => setRemove(undefined)}>بازگشت</Button><Button variant="danger" disabled={deletion.isPending}
        onClick={() => { if (remove) deletion.mutate(remove.id, { onSuccess: () => setRemove(undefined) }); }}>حذف</Button></div>
    </Modal>
  </Page>;
}

export function DraftWorkspace({ view, search, onNews }: { view: 'drafts' | 'generate'; search: WorkspaceSearch; onNews: OnNews }) {
  const drafts = useNewsQuery<Draft[]>('/drafts', '/drafts', view === 'drafts');
  const draft = useNewsQuery<Draft>('/drafts/' + search.draft, 'draft/' + search.draft, Boolean(search.draft));
  const status = useStatus();
  const notify = useWorkspace(state => state.notify);
  const selection = useWorkspace(state => state.selection);
  const setSelection = useWorkspace(state => state.setSelection);
  const [formIds, setFormIds] = useState(selection);
  const [query, setQuery] = useState('');
  const [tone, setTone] = useState('neutral');
  const [length, setLength] = useState('medium');
  const [instructions, setInstructions] = useState('');
  const [picker, setPicker] = useState(false);
  const [history, setHistory] = useState(false);
  const [preview, setPreview] = useState(false);
  const [generateImage, setGenerateImage] = useState(false);
  const image = useDraftImage(search.draft);
  const [edited, setEdited] = useState<DraftText>();
  const reports = useNewsQuery<ReportPage>(withQuery('/reports', { q: query }), 'pick/' + query, picker);
  const picked = useNewsQuery<Report[]>(withQuery('/selected', { ids: formIds.join(',') }), 'selected/' + formIds.join(','), formIds.length > 0);
  const generation = useNewsMutation<Draft, { sourceIds: string[]; tone: string; length: string; instructions: string; draftId?: string; generateImage: boolean }>('/drafts/generate');
  const save = useNewsMutation<Draft, DraftEdit>('/drafts/' + search.draft, 'PATCH');
  const liveDraft = search.draft && (draft.data ?? (generation.data?.id === search.draft ? generation.data : undefined));
  const value = edited ?? (liveDraft || undefined);
  const readyIds = formIds.length > 0 && picked.data?.length === formIds.length;
  const insufficient = picked.data?.length && picked.data.every(report => report.access === 'HEADLINE');

  useEffect(() => { if (draft.data && draft.data.id === search.draft) { setEdited(draft.data); setFormIds(draft.data.sources.map(report => report.id)); } }, [draft.data?.id, search.draft]);

  if (view === 'drafts') return <Page title="پیش‌نویس‌ها" description="نسخه‌های ذخیره‌شده برای ویرایش و بازبینی تحریریه." action={<Button variant="primary" onClick={() => { setSelection([]); onNews({ view: 'generate' }); }}><Plus size={17} />نگارش تازه</Button>}>
    <Card title="پیش‌نویس‌های خبر" icon={<FilePenLine size={19} />}>
      <Result query={drafts}>{items => items.length ? <div className="personal-list">{items.map(item => <div key={item.id}>
        <div><b dir="auto">{item.headline}</b><small>{datetime(item.updatedAt)} · {number(item.sources.length)} منبع</small></div>
        <Button variant="ghost" onClick={() => onNews({ view: 'generate', draft: item.id })}>ویرایش<ArrowLeft size={15} /></Button>
      </div>)}</div> : <Empty icon={<FilePenLine size={22} />} title="پیش‌نویسی ذخیره نشده است" />}</Result>
    </Card>
  </Page>;

  return <Page title="نگارش هوشمند" description="تهیه پیش‌نویس فارسی با ارجاع به گزارش‌های انتخاب‌شده."
    action={<Button onClick={() => onNews({ view: 'drafts' })}><FilePenLine size={16} />پیش‌نویس‌ها</Button>}>
    {status.isError && <p className="error-text">{status.error.message}</p>}
    {status.data && !status.data.aiConfigured && <div className="callout"><CircleHelp size={19} />برای تولید و ترجمه، اتصال هوش مصنوعی را در محیط سرور پیکربندی کنید.</div>}
    {draft.isError && <p className="error-text">{draft.error.message}</p>}
    <div className="draft-grid">
      <div>
        <Card title="منابع انتخاب‌شده" icon={<Newspaper size={18} />} action={<IconButton label="افزودن منبع" onClick={() => setPicker(true)}><Plus size={18} /></IconButton>}>
          {!formIds.length && <Empty title="منبعی انتخاب نشده است" action={<Button onClick={() => setPicker(true)}>انتخاب از جریان خبر</Button>} />}
          {!!formIds.length && <Result query={picked}>{items => <div className="picked-reports">{items.map(item => <div key={item.id}>
            <SourceMark source={item.source} size="small" /><span><b dir="auto">{item.title}</b><small>{item.source.name}{item.access === 'HEADLINE' && ' · فقط تیتر'}</small></span>
            <IconButton label="حذف از منابع" onClick={() => setFormIds(values => values.filter(id => id !== item.id))}><Trash2 size={15} /></IconButton>
          </div>)}</div>}</Result>}
        </Card>
        <Card title="تنظیمات نگارش" icon={<Settings size={17} />}><div className="settings-content">
          <label>لحن<Select value={tone} onChange={event => setTone(event.target.value)}><option value="neutral">خبری و بی‌طرف</option><option value="formal">رسمی</option><option value="plain">ساده و روشن</option></Select></label>
          <label>طول خبر<Select value={length} onChange={event => setLength(event.target.value)}><option value="short">کوتاه</option><option value="medium">متوسط</option><option value="long">مفصل</option></Select></label>
          <label>دستور تکمیلی<textarea rows={4} value={instructions} maxLength={2000} onChange={event => setInstructions(event.target.value)} placeholder="نکته‌های مورد تأکید تحریریه" /></label>
          <label className="check image-option"><input type="checkbox" checked={generateImage} disabled={generation.isPending}
            onChange={event => setGenerateImage(event.target.checked)} /><Image size={16} />تولید تصویر اصلی</label>
          {Boolean(insufficient) && <p className="error-text">برای نگارش، دست‌کم یک گزارش دارای خلاصه یا متن انتخاب کنید.</p>}
          {generation.isError && <p className="error-text">{generation.error.message}</p>}
          <Button variant="primary" disabled={!status.data?.aiConfigured || !readyIds || Boolean(insufficient) || generation.isPending}
            onClick={() => generation.mutate({ sourceIds: formIds, tone, length, instructions, draftId: search.draft, generateImage }, {
              onSuccess: result => { setEdited(result); onNews({ view: 'generate', draft: result.id }); notify('نسخه تازه ذخیره شد'); },
            })}><Sparkles size={16} />{generation.isPending ? 'در حال تولید…' : search.draft ? 'تولید نسخه جدید' : 'تولید پیش‌نویس'}</Button>
        </div></Card>
      </div>
      <Card title="پیش‌نویس خبر" icon={<FilePenLine size={18} />} action={liveDraft && <Button variant="ghost" onClick={() => setHistory(true)}>تاریخچه نسخه‌ها</Button>}>
        {generation.isPending && !value ? <Waiting /> : !value ? <Empty icon={<Sparkles size={24} />} title="پیش‌نویس اینجا نمایش داده می‌شود" description="منابع را انتخاب کنید و تولید پیش‌نویس را بزنید." /> :
          <div className="draft-output">
            <div className="callout"><CircleHelp size={17} />ادعاها، نقل‌قول‌ها و ارجاع‌ها را قبل از استفاده بررسی کنید.</div>
            <label>تیتر<input value={value.headline} maxLength={400} onChange={event => setEdited({ ...value, headline: event.target.value })} /></label>
            {liveDraft && <ImageEditor key={liveDraft.id} image={image} configured={Boolean(status.data?.aiConfigured)} />}
            <label>لید<textarea rows={3} value={value.lead} maxLength={4000} onChange={event => setEdited({ ...value, lead: event.target.value })} /></label>
            <label>متن خبر</label><Suspense fallback={<Waiting compact />}><DraftEditor body={value.body} change={body => setEdited(previous => ({ ...(previous ?? value), body }))} /></Suspense>
            {liveDraft && <div className="draft-citations"><b>ارجاع‌های منبع</b>{value.citations.map(index => {
              const source = liveDraft.sources[index - 1];
              return source && <a key={index} href={source.url} target="_blank" rel="noreferrer"><Link2 size={14} />[{number(index)}] <span dir="auto">{source.title}</span></a>;
            })}</div>}
            {save.isError && <p className="error-text">{save.error.message}</p>}
            <div className="dialog-actions">
              <Button onClick={() => downloadText(value.headline, [value.headline, value.lead, value.body, ...(liveDraft ? value.citations.flatMap(index => liveDraft.sources[index - 1] ? ['[' + index + '] ' + liveDraft.sources[index - 1].url] : []) : [])].join('\n\n'))}><Download size={16} />دریافت متن</Button>
              <Button disabled={!liveDraft} onClick={() => setPreview(true)}><Eye size={16} />پیش‌نمایش خبر</Button>
              <Button variant="primary" disabled={!search.draft || !value.headline.trim() || !value.body.trim() || save.isPending} onClick={() =>
                save.mutate({ headline: value.headline, lead: value.lead, body: value.body, citations: value.citations, image: image.metadata }, { onSuccess: () => notify('پیش‌نویس ذخیره شد') })}><Check size={16} />ذخیره ویرایش</Button>
            </div>
          </div>}
      </Card>
    </div>
    <Modal open={picker} onOpenChange={setPicker} title="انتخاب گزارش‌ها">
      <label className="picker-search"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="جستجو در جریان خبر…" aria-label="جستجو در منابع انتخابی" /></label>
      <div className="selection-checklist tall"><Result query={reports}>{data => data.items.map(report => <label key={report.id}><input type="checkbox" checked={formIds.includes(report.id)} onChange={() =>
        setFormIds(values => values.includes(report.id) ? values.filter(id => id !== report.id) : [...values, report.id].slice(0, 12))} /><span dir="auto">{report.title}</span></label>)}</Result></div>
      <div className="dialog-actions"><Button variant="primary" onClick={() => setPicker(false)}>تأیید انتخاب · {number(formIds.length)}</Button></div>
    </Modal>
    <Modal open={preview} onOpenChange={setPreview} title="پیش‌نمایش خبر">
      {value && liveDraft && <ArticlePreview value={value} draft={liveDraft} image={image} />}
    </Modal>
    <Modal open={history} onOpenChange={setHistory} title="تاریخچه نسخه‌ها">
      <div className="modal-list">{liveDraft && liveDraft.versions.map((version, index) => <details key={version.id}><summary>{number(liveDraft.versions.length - index)} · {datetime(version.createdAt)} · {version.content.headline}</summary>
        <p dir="auto">{version.content.lead}</p><p dir="auto">{version.content.body}</p></details>)}</div>
    </Modal>
  </Page>;
}
