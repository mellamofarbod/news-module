import { ArrowDown, ArrowLeft, ArrowUpLeft, Bookmark, Check, ChevronDown, Filter, LayoutList, Maximize2, Minimize2, Network, Newspaper, Plus, RefreshCw, Search, X, Zap } from 'lucide-react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { FeedFilters, NewsEvent, NewsSource, NewsTab, Preferences, Report, ReportDetail, ReportPage } from '@newsroom/shared';
import { api, useNewsMutation, useNewsQuery, useStatus, withQuery } from './api';
import { Button, dateLabel, datetime, Empty, Failure, IconButton, Modal, number, Select, time, useWorkspace, Waiting } from './core';
import type { WorkspaceSearch } from './main';
import { categories, health, HealthDetails, sourceName, SourceMark } from './source-navigation';
import { ChannelMessage } from './telegram';
export { SourceMark } from './source-navigation';
import { EventView, ReportReader } from './reader';

export type OnNews = (search: WorkspaceSearch, replace?: boolean) => void;
export const sortLabels = { feed: 'اخبار روز', events: 'رویدادها', breaking: 'اخبار فوری', unread: 'خوانده‌نشده‌ها', bookmarks: 'ذخیره‌شده‌ها' };
const stopShortcuts = (element: EventTarget | null) => element instanceof HTMLElement && Boolean(element.closest('input,textarea,select,[contenteditable=true],[role=dialog]'));

function DateDivider({ item, previous }: { item: Report; previous?: Report }) {
  const day = dateLabel(item.sortAt);
  if (previous && day === dateLabel(previous.sortAt)) return null;
  return <div className="wire-day">{day === dateLabel(new Date()) ? 'امروز · ' : ''}{day}</div>;
}

export function FeedItem({ report, active, open, select, selected, bookmark, compact = false }: {
  report: Report; active: boolean; open: () => void; select?: () => void; selected?: boolean;
  bookmark?: () => void; compact?: boolean;
}) {
  return <div className={['feed-item', active ? 'selected' : '', compact ? 'compact' : '', report.read ? 'has-read' : ''].join(' ')}>
    <button className="feed-item-open" onClick={open} aria-current={active ? 'true' : undefined}>
      <span className="feed-meta">
        <SourceMark source={report.source} size="small" /><span className="feed-source" dir="auto">{sourceName(report.source)}</span>
        {report.breaking && <span className="badge urgent"><Zap size={11} fill="currentColor" />فوری</span>}
        <time dir="ltr" dateTime={report.publishedAt ?? report.observedAt} title={datetime(report.publishedAt ?? report.observedAt)}>{time(report.publishedAt ?? report.observedAt)}</time>
      </span>
      <span className="feed-title" dir="auto">{report.title}</span>
      {!compact && report.summary && <span className="feed-summary" dir="auto">{report.summary}</span>}
      <span className="feed-foot">
        {report.sections.some(section => /^(economy|اقتصاد|اقتصادی)$/i.test(section)) && <span className="small-label">اقتصاد</span>}
        {report.source.kind === 'INTERNATIONAL' && ['Iran', 'Tehran', 'Hormuz'].filter(word =>
          new RegExp('\\b' + word + '\\b', 'i').test(report.title + ' ' + report.summary)).map(word =>
          <span key={word} className="small-label wire-keyword" dir="ltr">{word}</span>)}
        {report.language === 'en' && <span className="small-label" dir="ltr">EN</span>}
        {report.via === 'Google News' && <span className="small-label">Google News</span>}
        {report.source.kind === 'SOCIAL' && <span className="small-label">تلگرام</span>}
        {!report.read && <span className="unread-dot" title="خوانده‌نشده" />}
      </span>
    </button>
    {select && <button className={'pick-item ' + (selected ? 'picked' : '')} aria-label={selected ? 'برداشتن از انتخاب' : 'انتخاب مطلب'} aria-pressed={selected} onClick={select}>{selected && <Check size={13} />}</button>}
    {bookmark && <IconButton className={'row-bookmark ' + (report.bookmarked ? 'marked' : '')} label={report.bookmarked ? 'حذف نشان' : 'نشان‌کردن مطلب'} onClick={bookmark}>
      <Bookmark size={15} fill={report.bookmarked ? 'currentColor' : 'none'} />
    </IconButton>}
  </div>;
}

export function NewsWorkspace({ view, search, onNews, sources, changePreferences }: {
  view: NewsTab; search: WorkspaceSearch; onNews: OnNews; sources: NewsSource[];
  changePreferences: (value: Partial<Preferences>) => void;
}) {
  const client = useQueryClient();
  const status = useStatus();
  const navigation = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [saveSearch, setSaveSearch] = useState(false);
  const [groupReports, setGroupReports] = useState(false);
  const [input, setInput] = useState(search.q ?? '');
  const [until, setUntil] = useState<string>();
  const [phoneReader, setPhoneReader] = useState(Boolean(search.report || search.event));
  const [resizing, setResizing] = useState(false);
  const [width, setWidth] = useState<number>();
  const preferences = useWorkspace(state => state.preferences);
  const selection = useWorkspace(state => state.selection);
  const toggle = useWorkspace(state => state.toggleSelection);
  const toggleSelection = (id: string) => {
    if (selection.length >= 12 && !selection.includes(id)) notify('حداکثر ۱۲ منبع انتخاب کنید');
    else toggle(id);
  };
  const setSelection = useWorkspace(state => state.setSelection);
  const notify = useWorkspace(state => state.notify);
  const focus = useWorkspace(state => state.focus);
  const toggleFocus = useWorkspace(state => state.toggleFocus);
  const compose = useWorkspace(state => state.compose);
  const setReading = useWorkspace(state => state.setReading);
  const hasComposer = useWorkspace(state => Boolean(state.composition));
  const currentSource = sources.find(s => s.id === search.source);
  const eventsMode = view === 'events';
  const channel = !eventsMode && currentSource?.kind === 'SOCIAL' ? currentSource : undefined;
  const sections = new Set((currentSource ? [currentSource] : sources.filter(s => !search.kind || s.kind === search.kind))
    .flatMap(s => s.activity?.sections ?? []).filter(Boolean));
  const category = categories.find(c => c.kind === search.kind);
  const flag = ['unread', 'bookmarks', 'breaking'].includes(view) ? view as FeedFilters['flag'] : search.flag;
  const filters: FeedFilters = useMemo(() => ({ flag, q: search.q, source: search.source, kind: search.kind, section: search.section,
    language: search.language, period: search.period, group: search.group }), [flag, search.q, search.source, search.kind, search.section, search.language, search.period, search.group]);
  const basePath = withQuery('/reports', filters);
  const fetchFeed = useInfiniteQuery({
    queryKey: ['news', 'feed', basePath, until], enabled: !eventsMode,
    initialPageParam: '' as string,
    queryFn: ({ pageParam, signal }) => api<ReportPage>(withQuery('/reports', { ...filters, cursor: pageParam, until }), { signal }),
    getNextPageParam: page => page.next ?? undefined, refetchInterval: 30_000,
  });
  const eventList = useNewsQuery<NewsEvent[]>(withQuery('/events', filters), 'events/' + basePath, eventsMode, 45_000);
  const rows = fetchFeed.data?.pages.flatMap(page => page.items) ?? [];
  const currentEvent = search.event ?? (eventsMode ? eventList.data?.[0]?.id : undefined);
  const selectedId = channel ? undefined : search.report ?? (!eventsMode && !search.event ? rows[0]?.id : undefined);
  const detail = useNewsQuery<ReportDetail>('/reports/' + selectedId, 'report/' + selectedId, Boolean(selectedId));
  const eventPath = search.event && !eventList.isPending && !eventList.data?.some(event => event.id === currentEvent)
    && !Object.values(filters).some(Boolean)
    ? '/events/' + currentEvent : withQuery('/events/' + currentEvent + '/coverage', filters);
  const eventQuery = useNewsQuery<NewsEvent>(eventPath, eventPath, Boolean(currentEvent && (!eventsMode || !eventList.isPending)));
  useEffect(() => {
    setReading(selectedId);
    return () => setReading(undefined);
  }, [selectedId, setReading]);
  useEffect(() => {
    if (channel && focus) toggleFocus();
  }, [channel, focus, toggleFocus]);
  const patch = useNewsMutation<Report, { id: string; read?: boolean; bookmarked?: boolean; breaking?: boolean }>(
    value => '/reports/' + value.id, 'PATCH', ({ id: _id, ...value }) => value,
  );
  const refresh = useNewsMutation<{ running: boolean }, undefined>('/refresh');
  const latest = fetchFeed.data?.pages[0]?.latest;
  const newItems = Boolean(latest && until && latest > until);
  const viewTitle = sortLabels[view as keyof typeof sortLabels] ?? 'همه مطالب';

  useEffect(() => { setInput(search.q ?? ''); }, [search.q]);
  useEffect(() => { setPhoneReader(Boolean(search.report || search.event)); }, [search.report, search.event]);
  useEffect(() => { setUntil(undefined); viewport.current?.scrollTo(0, 0); }, [basePath, eventsMode]);
  useEffect(() => {
    if (latest && !until) setUntil(latest);
  }, [latest, until]);
  useEffect(() => {
    if (refresh.data?.running && status.data && !status.data.running) {
      void client.invalidateQueries({ queryKey: ['news', 'feed'] });
    }
  }, [status.data?.running, refresh.data?.running, client, status.data]);

  function apply(next: Partial<WorkspaceSearch>, replace = false) {
    onNews({ ...search, report: undefined, event: undefined, ...next }, replace);
  }
  function openReport(item: Report, mark = true) {
    onNews({ ...search, report: item.id, event: undefined });
    setPhoneReader(true);
    if (mark && !item.read) patch.mutate({ id: item.id, read: true });
  }
  function openEvent(id: string) {
    onNews({ ...search, view: 'events', event: id, report: undefined });
    setPhoneReader(true);
  }
  function showNew() {
    setUntil(latest ?? undefined);
    viewport.current?.scrollTo(0, 0);
    void fetchFeed.refetch();
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('[role=dialog]') || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || stopShortcuts(event.target)) return;
      const selected = detail.data;
      const index = rows.findIndex(row => row.id === selectedId);
      switch (event.code) {
        case 'Slash': event.preventDefault(); searchInput.current?.focus(); break;
        case 'KeyJ': if (!channel && rows[index + 1]) { event.preventDefault(); openReport(rows[index + 1]); } break;
        case 'KeyK': if (index > 0) { event.preventDefault(); openReport(rows[index - 1]); } break;
        case 'KeyB': if (selected) { event.preventDefault(); patch.mutate({ id: selected.id, bookmarked: !selected.bookmarked }); } break;
        case 'KeyM': if (selected) { event.preventDefault(); patch.mutate({ id: selected.id, read: !selected.read }); } break;
        case 'KeyF': if (selected || currentEvent) { event.preventDefault(); toggleFocus(); } break;
        case 'Escape': if (focus) toggleFocus(); else setPhoneReader(false); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return <div className={'news-workspace ' + (phoneReader ? 'phone-reader-open' : '')} ref={navigation}>
    <section className={'module-top ' + (!currentSource ? 'combined-wire' : '')}>
      <div className="module-head">
        <div className="wire-title">
          {currentSource && <SourceMark source={currentSource} />}
          <div><h2 dir="auto">{currentSource ? sourceName(currentSource) : category?.name ?? (eventsMode ? 'اخبار روز' : viewTitle)}</h2>
            {currentSource && <small>{health(currentSource).label} · آخرین دریافت موفق {datetime(health(currentSource).success)}</small>}
          </div>
          {currentSource && <details className="source-info"><summary>وضعیت منبع</summary><HealthDetails source={currentSource} /></details>}
          {channel && <a dir="ltr" href={channel.site} target="_blank" rel="noreferrer">@{channel.site.split('/').pop()} <ArrowUpLeft size={14} /></a>}
        </div>
        <div className="module-actions">
          <Button title="به‌روزرسانی" onClick={() => refresh.mutate(undefined, { onSuccess: result => {
            notify(result.running ? 'دریافت خبرها آغاز شد' : status.data?.mode === 'demo' ? 'داده‌های نمایشی به‌روز هستند' : 'درخواست به‌روزرسانی ثبت شد');
            if (!result.running) void fetchFeed.refetch();
          } })} disabled={refresh.isPending || status.data?.running}><RefreshCw size={16} className={status.data?.running ? 'spin' : ''} />به‌روزرسانی</Button>
          <Button className="wire-create-small" variant="primary" onClick={() => compose()}><Plus size={16} />ایجاد خبر</Button>
        </div>
      </div>
      <div className="module-toolbar">
        <div className="segmented" aria-label="نوع نمایش خبر">
          <button className={!eventsMode ? 'active' : ''} onClick={() => apply({ view: undefined, flag })}><LayoutList size={15} />تازه‌ترین</button>
          <button className={eventsMode ? 'active' : ''} onClick={() => apply({ view: 'events', flag })}><Network size={15} />گروه‌بندی</button>
        </div>
        <form className="news-search" onSubmit={event => { event.preventDefault(); apply({ q: input.trim() || undefined }); }}>
          <button aria-label="جستجو" type="submit"><Search size={17} /></button>
          <input ref={searchInput} value={input} aria-label="جستجو در مطالب" onChange={event => setInput(event.target.value)} placeholder="جستجو در مطالب…" />
          {input ? <IconButton label="پاک‌کردن جستجو" onClick={() => { setInput(''); apply({ q: undefined }); }}><X size={15} /></IconButton> : <kbd>/</kbd>}
        </form>
        <div className="toolbar-filters">
          <Select aria-label="وضعیت خبر" value={flag ?? ''} onChange={event => apply({ view: eventsMode ? 'events' : undefined, flag: (event.target.value || undefined) as FeedFilters['flag'] })}>
            <option value="">همه مطالب</option><option value="unread">خوانده‌نشده</option><option value="breaking">فوری</option><option value="bookmarks">ذخیره‌شده</option>
          </Select>
          <Button aria-label="فیلترها" aria-expanded={filtersOpen} className={filtersOpen || search.section || search.language || search.period ? 'filter-active' : ''} onClick={() => setFiltersOpen(value => !value)}><Filter size={15} />فیلترها<ChevronDown size={13} /></Button>
          {!channel && <IconButton label={focus ? 'خروج از نمایش متمرکز' : 'نمایش متمرکز'} onClick={toggleFocus}>{focus ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</IconButton>}
        </div>
      </div>
      {filtersOpen && <div className="filter-row">
        <Select aria-label="بخش" value={search.section ?? ''} onChange={event => apply({ section: event.target.value || undefined })}><option value="">همه بخش‌ها</option><option value="economy">اقتصاد</option>
          {[...sections].filter(s => !/^(economy|اقتصاد|اقتصادی)$/i.test(s)).map(s => <option key={s} value={s}>{s}</option>)}</Select>
        <Select aria-label="زبان مطلب" value={search.language ?? ''} onChange={event => apply({ language: (event.target.value || undefined) as FeedFilters['language'] })}><option value="">همه زبان‌ها</option><option value="fa">فارسی</option><option value="en">انگلیسی</option></Select>
        <Select aria-label="بازه زمانی" value={search.period ?? ''} onChange={event => apply({ period: (event.target.value || undefined) as FeedFilters['period'] })}><option value="">همه زمان‌ها</option><option value="1">یک ساعت اخیر</option><option value="6">شش ساعت اخیر</option><option value="24">۲۴ ساعت اخیر</option><option value="168">هفت روز اخیر</option></Select>
        <Button variant="ghost" onClick={() => setSaveSearch(true)}><Bookmark size={15} />ذخیره جستجو</Button>
      </div>}
      {refresh.isError && <p className="error-text toolbar-error">{refresh.error.message}</p>}
    </section>
    <div className={'news-split ' + (channel ? 'channel-mode' : '')} style={{ '--feed-width': (width ?? preferences.feedWidth) + 'px' } as React.CSSProperties}>
      <section className="feed-pane" aria-label={eventsMode ? 'فهرست رویدادها' : 'فهرست مطالب'}>
        <div className="feed-header"><div><b>{channel ? 'پیام‌ها' : eventsMode ? 'آخرین رویدادها' : 'آخرین مطالب'}</b>
          <span className="count-pill">{number(eventsMode ? eventList.data?.length ?? 0 : fetchFeed.data?.pages[0]?.total ?? 0)}</span></div>
          {channel ? <small className="muted">نمای عمومی تلگرام · ممکن است برخی پیام‌ها در دسترس نباشند</small> : <IconButton label={preferences.density === 'compact' ? 'نمایش باز' : 'نمایش فشرده'} onClick={() =>
            changePreferences({ density: preferences.density === 'compact' ? 'comfortable' : 'compact' })}><LayoutList size={17} /></IconButton>}
        </div>
        {selection.length > 0 && <div className="selection-bar"><span>{number(selection.length)} انتخاب</span>
          <Button onClick={() => compose(selection)}><Plus size={15} />{hasComposer ? 'افزودن به خبر' : 'ایجاد خبر'}</Button>
          <IconButton label="دسته‌بندی مطالب" onClick={() => setGroupReports(true)}><Network size={16} /></IconButton>
          <IconButton label="پاک‌کردن انتخاب" onClick={() => setSelection([])}><X size={16} /></IconButton>
        </div>}
        {newItems && !eventsMode && <button className="new-items" onClick={showNew}><ArrowDown size={15} />مطالب تازه را نمایش بده</button>}
        <div className="feed-scroll" ref={viewport}>
          {eventsMode ? eventList.isPending ? <Waiting /> : eventList.isError ? <Failure error={eventList.error} retry={eventList.refetch} />
            : eventList.data.length ? eventList.data.map(event => <button className={'event-list-item ' + (currentEvent === event.id ? 'selected' : '')}
              key={event.id} onClick={() => openEvent(event.id)}><span className="event-icon"><Network size={17} /></span>
              <span><b dir="auto">{event.title}</b><small>{number(event.count)} مطلب · {datetime(event.updatedAt)}</small></span><ArrowLeft size={16} /></button>)
              : <Empty title="رویدادی پیدا نشد" description="با انتخاب مطالب می‌توانید یک رویداد بسازید." />
            : fetchFeed.isPending ? <Waiting />
              : fetchFeed.isError && !rows.length ? <Failure error={fetchFeed.error} retry={fetchFeed.refetch} />
                : rows.length ? rows.map((report, index) => <Fragment key={report.id}>
                  <DateDivider item={report} previous={rows[index - 1]} />
                  {channel ? <ChannelMessage report={report} selected={selection.includes(report.id)} select={() => toggleSelection(report.id)}
                    onState={data => patch.mutate({ id: report.id, ...data })} /> : <FeedItem report={report} active={selectedId === report.id}
                  open={() => openReport(report)} select={() => toggleSelection(report.id)} selected={selection.includes(report.id)}
                  compact={preferences.density === 'compact'} bookmark={() => patch.mutate({ id: report.id, bookmarked: !report.bookmarked })} />}</Fragment>)
                  : <Empty title={status.data?.running ? 'خوراک‌ها در حال بررسی هستند' : 'مطلبی پیدا نشد'}
                    description={status.data?.running ? 'با پایان دریافت، مطالب در اینجا ظاهر می‌شوند.' : 'فیلترها را تغییر دهید یا وضعیت منابع را بررسی کنید.'}
                    action={<Button variant="ghost" onClick={() => onNews({ view: 'sources' })}>وضعیت منابع<ArrowLeft size={14} /></Button>} />}
          {fetchFeed.hasNextPage && !eventsMode && <div className="feed-more"><Button onClick={() => void fetchFeed.fetchNextPage()} disabled={fetchFeed.isFetchingNextPage}>{fetchFeed.isFetchingNextPage ? 'در حال دریافت…' : 'مطالب بیشتر'}<ArrowDown size={14} /></Button></div>}
          {fetchFeed.isFetchNextPageError && <div className="feed-more error-text">دریافت مطالب بیشتر ممکن نشد</div>}
        </div>
      </section>
      <div className={'resize-handle ' + (resizing ? 'dragging' : '')} role="separator" aria-label="عرض فهرست خبر" aria-orientation="vertical"
        aria-valuemin={300} aria-valuemax={520} aria-valuenow={width ?? preferences.feedWidth} tabIndex={0}
        onKeyDown={event => {
          const delta = event.key === 'ArrowLeft' ? 16 : event.key === 'ArrowRight' ? -16 : 0;
          if (delta) { event.preventDefault(); changePreferences({ feedWidth: Math.min(520, Math.max(300, preferences.feedWidth + delta)) }); }
        }}
        onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); setResizing(true); }}
        onPointerMove={event => {
          const grid = event.currentTarget.parentElement?.getBoundingClientRect();
          if (resizing && grid) setWidth(Math.round(Math.min(520, Math.max(300, grid.right - event.clientX))));
        }}
        onPointerUp={() => { if (width !== undefined) changePreferences({ feedWidth: width }); setWidth(undefined); setResizing(false); }}
        onPointerCancel={() => { setWidth(undefined); setResizing(false); }} />
      <section className="reader-pane" aria-label="خواندن و بررسی خبر">
        <div className="mobile-back"><Button variant="ghost" onClick={() => setPhoneReader(false)}><LayoutList size={16} />بازگشت به فهرست</Button></div>
        {currentEvent && !search.report ? eventQuery.isPending ? <Waiting /> : eventQuery.isError ? <Failure error={eventQuery.error} retry={eventQuery.refetch} /> :
          <EventView event={eventQuery.data} openReport={openReport} onGenerate={ids => compose(ids)} />
          : selectedId ? detail.isPending ? <Waiting /> : detail.isError ? <Failure error={detail.error} retry={detail.refetch} /> :
            <ReportReader key={detail.data.id} report={detail.data} onEvent={openEvent} onOpen={openReport}
              onGenerate={() => compose([detail.data.id])}
              onState={value => patch.mutate({ id: detail.data.id, ...value })} stateError={patch.error?.message} ai={status.data?.aiConfigured ?? false} />
            : <Empty icon={<Newspaper size={26} />} title="مطلبی را برای خواندن انتخاب کنید" />}
      </section>
    </div>
    <TitleModal open={saveSearch} close={() => setSaveSearch(false)} title="ذخیره جستجو" label="نام جستجو" submit={value => api('/saved-searches', { method: 'POST', body: { title: value, filters } })} />
    <TitleModal open={groupReports} close={() => setGroupReports(false)} title="ساخت رویداد از مطالب" label="عنوان رویداد"
      submit={async value => { const event = await api<NewsEvent>('/events', { method: 'POST', body: { title: value, reportIds: selection } }); setSelection([]); openEvent(event.id); }} />
  </div>;
}

export function TitleModal({ open, close, title, label, submit }: { open: boolean; close: () => void; title: string; label: string; submit: (value: string) => Promise<unknown> }) {
  const [value, setValue] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const client = useQueryClient();
  const notify = useWorkspace(state => state.notify);
  useEffect(() => { if (open) { setError(''); setValue(''); } }, [open]);
  return <Modal open={open} onOpenChange={next => { if (!next && !pending) close(); }} title={title}>
    <form className="form-stack" onSubmit={async event => {
      event.preventDefault(); setError(''); setPending(true);
      try { await submit(value.trim()); void client.invalidateQueries({ queryKey: ['news'] }); close(); notify('ذخیره شد'); }
      catch (cause) { setError((cause as Error).message); } finally { setPending(false); }
    }}>
      <label>{label}<input value={value} onChange={event => setValue(event.target.value)} required maxLength={500} autoFocus /></label>
      {error && <p className="error-text">{error}</p>}
      <div className="dialog-actions"><Button type="submit" variant="primary" disabled={pending || !value.trim()}>{pending ? 'در حال ذخیره…' : 'ذخیره'}</Button></div>
    </form>
  </Modal>;
}

export function ManualModal({ open, close, complete, sources }: { open: boolean; close: () => void; complete: (id: string) => void; sources: NewsSource[] }) {
  const create = useNewsMutation<Report, { title: string; url: string; text: string; sourceId?: string }>('/reports');
  return <Modal open={open} onOpenChange={next => { if (!next) { close(); create.reset(); } }} title="ثبت مطلب">
    <form className="form-stack" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      create.mutate({ title: String(data.get('title')).trim(), url: String(data.get('url')).trim(), text: String(data.get('text')), sourceId: String(data.get('source') || '') || undefined },
        { onSuccess: report => { close(); create.reset(); complete(report.id); } });
    }}>
      <label>عنوان<input name="title" required maxLength={500} placeholder="عنوان مطلب" /></label>
      <label>پیوند<input name="url" type="url" dir="ltr" required maxLength={2000} placeholder="https://" /></label>
      <label>منبع<Select name="source" defaultValue=""><option value="">منبع ثبت دستی</option>{sources.filter(source => ['LOCAL', 'SOCIAL', 'INTERNATIONAL'].includes(source.kind)).map(source => <option key={source.id} value={source.id}>{source.name}</option>)}</Select></label>
      <label>متن یا خلاصه<textarea name="text" rows={5} maxLength={50_000} placeholder="متن در دسترس یا یادداشت تحریریه" /></label>
      {create.isError && <p className="error-text">{create.error.message}</p>}
      <div className="dialog-actions"><Button variant="primary" type="submit" disabled={create.isPending}><Plus size={16} />ثبت مطلب</Button></div>
    </form>
  </Modal>;
}
