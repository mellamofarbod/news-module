import { Activity, Bell, Bookmark, ChevronDown, ChevronLeft, Command, FilePenLine, Files, Globe2, LayoutDashboard, ListFilter, ListOrdered, Newspaper, PanelRightClose, PanelRightOpen, Plus, Radio, Search, Settings, Tv, FolderOpen, CircleHelp, Clock3 } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { Alert, NewsSource, NewsTab } from '@newsroom/shared';
import { useNewsMutation, useNewsQuery, useStatus } from './api';
import { Button, dateLabel, datetime, Empty, IconButton, Modal, number, time, Toast, useWorkspace, Waiting } from './core';
import type { WorkspaceSearch } from './main';
import { ManualModal, NewsWorkspace } from './workspace';
import { SourceNavigation } from './source-navigation';
const NewsMaker = lazy(() => import('./news-maker'));
const Archive = lazy(() => import('./news-maker').then(m => ({ default: m.Archive })));
const IntelWorkspace = lazy(() => import('./views').then(module => ({ default: module.IntelWorkspace })));
const Management = lazy(() => import('./views').then(module => ({ default: module.Management })));
const WorldWorkspace = lazy(() => import('./views').then(module => ({ default: module.WorldWorkspace })));

type Navigate = (target: string, search: WorkspaceSearch, replace?: boolean) => void;

const modules = [
  { id: 'dashboard', label: 'پیشخوان', icon: LayoutDashboard },
  { id: 'news', label: 'اخبار', icon: Newspaper },
  { id: 'stories', label: 'سوژه‌ها', icon: FilePenLine },
  { id: 'programs', label: 'برنامه‌ها', icon: Tv },
  { id: 'rundown', label: 'کنداکتور', icon: ListOrdered },
  { id: 'assets', label: 'آرشیو رسانه', icon: FolderOpen },
  { id: 'settings', label: 'تنظیمات', icon: Settings },
];
const possibleViews: NewsTab[] = ['feed', 'events', 'breaking', 'unread', 'bookmarks', 'intel', 'world', 'discovery', 'watches', 'saved', 'sources', 'groups', 'generate', 'drafts'];
const viewLabels: Record<NewsTab, string> = {
  feed: 'اخبار روز', events: 'رویدادها', breaking: 'اخبار فوری', unread: 'خوانده‌نشده‌ها', bookmarks: 'ذخیره‌شده‌ها',
  intel: 'رصد هوشمند', world: 'نمای جهان', discovery: 'ایران در جهان', watches: 'تحت نظر', saved: 'جستجوهای ذخیره‌شده',
  sources: 'مدیریت منابع', groups: 'گروه‌های منابع', generate: 'نگارش هوشمند', drafts: 'اخبار تولیدشده',
};

function Header({ module, view, go, search }: { module: string; view: NewsTab; go: Navigate; search: WorkspaceSearch }) {
  const [now, setNow] = useState(() => new Date());
  const [openAlerts, setOpenAlerts] = useState(false);
  const [openSearch, setOpenSearch] = useState(false);
  const [input, setInput] = useState(search.q ?? '');
  const status = useStatus();
  const alerts = useNewsQuery<Alert[]>('/alerts', '/alerts', openAlerts);
  const acknowledge = useNewsMutation<unknown, string>(id => '/alerts/' + id, 'PATCH', () => undefined);
  const current = modules.find(item => item.id === module);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(new Date()), 15_000);
    const shortcut = (event: KeyboardEvent) => {
      if (document.querySelector('[role=dialog]')) return;
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyK') {
        event.preventDefault();
        setOpenSearch(value => !value);
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => { window.clearInterval(tick); window.removeEventListener('keydown', shortcut); };
  }, []);

  return <header className="global-header">
    <div className="breadcrumb">
      <span className="workspace-symbol"><Activity size={17} /></span><strong>اتاق خبر</strong><ChevronLeft size={13} />
      <span>{current?.label ?? 'اخبار'}</span>{module === 'news' && view !== 'feed' && <><ChevronLeft size={13} /><span>{viewLabels[view]}</span></>}
      {status.data?.mode === 'demo' && <span className="demo-tag">نسخه نمایشی</span>}
    </div>
    <div className="top-actions">
      <button className="global-search" onClick={() => { setInput(search.q ?? ''); setOpenSearch(true); }}>
        <Search size={16} /><span>جستجو در اتاق خبر</span><kbd dir="ltr"><Command size={11} /> K</kbd>
      </button>
      <span className="top-separator" />
      <span className="top-date"><Clock3 size={15} />{dateLabel(now)}<b dir="ltr">{time(now)}</b></span>
      <IconButton className="alert-button" label="اعلان‌ها" onClick={() => setOpenAlerts(true)}><Bell size={19} />{Boolean(status.data?.counts.alerts) && <i />}</IconButton>
      <span className="small-avatar" aria-label="کاربر تحریریه">ت</span>
    </div>
    <Modal open={openSearch} onOpenChange={setOpenSearch} title="جستجو در خبرها">
      <form className="form-stack" onSubmit={event => {
        event.preventDefault();
        go('news', { q: input.trim() || undefined });
        setOpenSearch(false);
      }}>
        <label>عبارت جستجو<input autoFocus value={input} onChange={event => setInput(event.target.value)} placeholder="تیتر، کلیدواژه یا نام…" /></label>
        <div className="dialog-actions"><Button type="submit" variant="primary"><Search size={16} />جستجو</Button></div>
      </form>
    </Modal>
    <Modal open={openAlerts} onOpenChange={setOpenAlerts} title="اعلان‌های رصد">
      {alerts.isError && <p className="error-text">{alerts.error.message}</p>}
      {alerts.isPending && <p className="muted">در حال دریافت اعلان‌ها…</p>}
      {alerts.data?.length === 0 && <Empty icon={<Bell size={22} />} title="اعلان تازه‌ای ندارید" description="مطالب تازه مطابق رصدهای شما در اینجا ظاهر می‌شوند." />}
      <div className="modal-list">{alerts.data?.map(alert => (
        <button className={'alert-row ' + (!alert.acknowledged ? 'is-new' : '')} key={alert.id} onClick={() => {
          if (!alert.acknowledged) acknowledge.mutate(alert.id);
          go('news', { report: alert.report.id });
          setOpenAlerts(false);
        }}><b dir="auto">{alert.report.title}</b><small>{alert.watchTitle} · {datetime(alert.createdAt)}</small></button>
      ))}</div>
    </Modal>
  </header>;
}

export function Newsroom({ module, search, go }: { module: string; search: WorkspaceSearch; go: Navigate }) {
  const status = useStatus();
  const sourceQuery = useNewsQuery<NewsSource[]>('/sources', 'sources', true, 15_000);
  const preferences = useWorkspace(state => state.preferences);
  const update = useWorkspace(state => state.update);
  const focus = useWorkspace(state => state.focus);
  const savePreferences = useNewsMutation<unknown, Partial<typeof preferences>>('/preferences', 'PATCH', undefined, false);
  const preferenceQuery = useNewsQuery<Partial<typeof preferences>>('/preferences');
  const loadedPreference = useRef(false);
  const [showHelp, setShowHelp] = useState(false);
  const composition = useWorkspace(state => state.composition);
  const compose = useWorkspace(state => state.compose);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [createReport, setCreateReport] = useState(false);
  const view = possibleViews.includes(search.view!) && search.view !== 'generate' ? search.view! : 'feed';
  useEffect(() => {
    if (module === 'news' && (search.view === 'generate' || search.draft) && !useWorkspace.getState().composition) {
      compose([], search.draft);
    }
  }, [module, search.draft, search.view, compose]);
  useEffect(() => {
    if (!toolsOpen) return;
    const dismiss = (event: Event) => {
      if (!(event.target instanceof Element && event.target.closest('.wire-options'))) setToolsOpen(false);
    };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setToolsOpen(false); };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', key); };
  }, [toolsOpen]);
  const current = modules.find(item => item.id === module);
  const onNews = (next: WorkspaceSearch, replace = false) => go('news', next, replace);
  const open = (next: NewsTab, filters: WorkspaceSearch = {}) => {
    setMobileNav(false);
    onNews({ view: next === 'feed' ? undefined : next, ...filters });
  };
  const choose = (next: NewsTab) => { setToolsOpen(false); open(next); };

  useEffect(() => {
    if (!loadedPreference.current && preferenceQuery.data) {
      loadedPreference.current = true;
      const { density, feedWidth, navCollapsed, imageModel, imageStyle, imageRatio, imageQuality, autoReference, liveImageSearch } = preferenceQuery.data;
      update({ density, feedWidth, navCollapsed, imageModel, imageStyle, imageRatio, imageQuality, autoReference, liveImageSearch });
    }
  }, [preferenceQuery.data, update]);
  const changePreferences = (patch: Partial<typeof preferences>) => { update(patch); savePreferences.mutate(patch); };

  function navLink(next: NewsTab, Icon: typeof Newspaper, count?: number) {
    const active = next === 'feed' ? ['feed', 'events', 'unread', 'breaking'].includes(view) && !search.kind && !search.source && !search.group && search.flag !== 'bookmarks' : view === next || (next === 'bookmarks' && search.flag === 'bookmarks');
    return <button key={next} className={'sub-link ' + (active ? 'active' : '')} onClick={() => choose(next)} aria-current={active ? 'page' : undefined}>
      <Icon size={17} /><span>{viewLabels[next]}</span>{count !== undefined && count > 0 && <small>{number(count)}</small>}
    </button>;
  }

  return <div className={'app ' + (focus ? 'focus-mode' : '')}>
    <nav className="rail" aria-label="بخش‌های اتاق خبر">
      <button className="brand-mark" title="اتاق خبر" aria-label="صفحه اخبار" onClick={() => go('news', {})}><Radio size={26} strokeWidth={1.8} /></button>
      <div className="rail-main">{modules.slice(0, 6).map(item => <button key={item.id} className={'rail-link ' + (module === item.id ? 'active' : '')}
        aria-current={module === item.id ? 'page' : undefined} onClick={() => go(item.id, {})}>
        <item.icon size={21} strokeWidth={1.75} /><span>{item.label}</span>
      </button>)}</div>
      <div className="rail-bottom">
        <button className={'rail-link ' + (module === 'settings' ? 'active' : '')} onClick={() => go('settings', {})} aria-current={module === 'settings' ? 'page' : undefined}><Settings size={21} strokeWidth={1.75} /><span>تنظیمات</span></button>
        <button className="rail-help" aria-label="راهنمای میانبرها" title="راهنمای میانبرها" onClick={() => setShowHelp(true)}><CircleHelp size={20} /></button>
      </div>
    </nav>
    <div className="shell">
      <Header module={module} view={view} search={search} go={go} />
      <div className="shell-body">
        {module === 'news' && (!preferences.navCollapsed || mobileNav) && <aside className={'news-nav ' + (mobileNav ? 'phone-nav-visible ' : '') + (preferences.navCollapsed ? 'nav-desktop-collapsed' : '')} aria-label="ناوبری بخش اخبار">
          <div className="news-nav-heading"><h1>اخبار</h1>
            <IconButton label="جمع‌کردن ناوبری اخبار" onClick={() => mobileNav ? setMobileNav(false) : changePreferences({ navCollapsed: true })}><PanelRightClose size={17} /></IconButton>
          </div>
          <Button variant="primary" className="new-report" onClick={() => { setMobileNav(false); compose(); }}>
            <Plus size={17} />{composition ? 'ادامه نگارش' : 'ایجاد خبر'}
          </Button>
          <div className="nav-scroll">
            {navLink('feed', Newspaper, status.data?.counts.unread)}
            <SourceNavigation sources={sourceQuery.data ?? []} search={search} open={filters => open('feed', filters)} />
            {sourceQuery.isError && <Button onClick={() => void sourceQuery.refetch()}>دریافت دوباره منابع</Button>}
            <div className="sub-group wire-personal">
              {navLink('bookmarks', Bookmark, status.data?.counts.bookmarks)}
              {navLink('drafts', FilePenLine)}
            </div>
          </div>
          <div className="wire-options">
            <button className="sub-link" aria-expanded={toolsOpen} onClick={() => setToolsOpen(!toolsOpen)}><Files size={16} />ابزارهای بیشتر<ChevronDown size={14} /></button>
            {toolsOpen && <div className="wire-tools">
              <button className="sub-link" onClick={() => { setMobileNav(false); setToolsOpen(false); setCreateReport(true); }}><Plus size={16} />ثبت مطلب</button>
              <button className="sub-link" onClick={() => { setToolsOpen(false); open('feed', { source: 'manual' }); }}><FilePenLine size={16} />مطالب دستی</button>
              {navLink('intel', Activity)}{navLink('world', Globe2)}{navLink('discovery', Radio)}
              {navLink('watches', Bell)}{navLink('saved', ListFilter)}{navLink('groups', Files)}
            </div>}
            {navLink('sources', Settings)}
          </div>
        </aside>}
        <main className="main-workspace">
          {module === 'news' && preferences.navCollapsed && <IconButton className="expand-nav" label="بازکردن ناوبری اخبار" onClick={() => changePreferences({ navCollapsed: false })}><PanelRightOpen size={20} /></IconButton>}
          {module === 'news' && <IconButton className="expand-nav expand-mobile-nav" label="منوی میز خبر" onClick={() => setMobileNav(value => !value)}><PanelRightOpen size={18} /></IconButton>}
          <Suspense fallback={<Waiting />}>
          {module === 'news' && (view === 'intel'
            ? <IntelWorkspace onNews={onNews} />
            : view === 'world' || view === 'discovery'
              ? <WorldWorkspace key={view} view={view} search={search} onNews={onNews} />
              : view === 'drafts'
                ? <Archive />
                : ['sources', 'saved', 'groups', 'watches'].includes(view)
                  ? <Management key={view} view={view} sources={sourceQuery.data ?? []} search={search} onNews={onNews} />
                  : <NewsWorkspace view={view} search={search} onNews={onNews} sources={sourceQuery.data ?? []} changePreferences={changePreferences} />)}
          {module === 'settings' && <Management view="settings" sources={sourceQuery.data ?? []} search={search} onNews={onNews} changePreferences={changePreferences} />}
          {module !== 'news' && module !== 'settings' && <div className="module-placeholder"><Empty title={current?.label ?? 'بخش مورد نظر پیدا نشد'} description="این بخش در نسخه‌های بعدی در دسترس خواهد بود."
            icon={current ? <current.icon size={25} /> : undefined} action={<Button variant="primary" onClick={() => go('news', {})}><Newspaper size={16} />بازگشت به اخبار</Button>} /></div>}
          </Suspense>
        </main>
      </div>
    </div>
    {composition && <Suspense fallback={<Waiting compact />}><NewsMaker session={composition} visible={module === 'news'}
      sync={draft => { if (module === 'news') onNews({ ...search, view: search.view === 'generate' ? undefined : search.view, draft }, true); }} /></Suspense>}
    <ManualModal open={createReport} close={() => setCreateReport(false)} sources={sourceQuery.data ?? []} complete={report => onNews({ report, source: 'manual' })} />
    <Modal open={showHelp} onOpenChange={setShowHelp} title="میانبرهای میز خبر">
      <dl className="shortcut-list"><div><dt>جستجوی اتاق خبر</dt><dd dir="ltr">Ctrl / ⌘ + K</dd></div><div><dt>جستجو در جریان خبر</dt><dd>/</dd></div>
        <div><dt>مطلب بعدی یا قبلی</dt><dd dir="ltr">J / K</dd></div><div><dt>نشان‌کردن مطلب</dt><dd>B</dd></div>
        <div><dt>وضعیت خواندن</dt><dd>M</dd></div><div><dt>تمرکز روی متن</dt><dd>F</dd></div></dl>
    </Modal>
    <Toast />
  </div>;
}
