import { useInfiniteQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Check, ChevronDown, Copy, Download, Eye, FilePenLine, History, Image, Minus, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import type { ArchiveEntry, ArchivePage, Draft, DraftText, Report, ReportPage, Suggestion, WritingMode, ImageOptions } from '@newsroom/shared';
import { api, prefix, useNewsMutation, useNewsQuery, useStatus, withQuery } from './api';
import { Button, datetime, downloadText, Empty, Failure, IconButton, Modal, number, Select, useWorkspace, Waiting, type Composition } from './core';
import { PhotoControls, usePhotoOptions } from './photo-controls';
import { ArticlePreview, cleanPublication, ImageEditor, useDraftImage, type DraftEdit } from './draft-image';
import { clipboard } from './reader';
import { SourceMark, sourceName } from './source-navigation';

const DraftEditor = lazy(() => import('./draft-editor'));
const blank: DraftText = { headline: '', lead: '', body: '', citations: [] };
const modes: Record<WritingMode, string> = { standard: 'استاندارد', quick: 'سریع', detailed: 'تفصیلی', attributed: 'به نقل از' };
const hints: Record<WritingMode, string> = {
  standard: 'خبر متعادل با مهم‌ترین نکته در لید',
  quick: 'یک لید کوتاه و یک بند برای اصل خبر',
  detailed: 'شرح کامل‌تر جزئیات و زمینه بر اساس منابع',
  attributed: 'نام منابع یک‌بار در ابتدای لید می‌آید. روایت با بیان تازه و بدون شماره ارجاع است.',
};
const textOf = (value: DraftText, sources: Report[]) => {
  const published = cleanPublication(value);
  return [published.headline, published.lead, published.body, ...published.citations.flatMap(i => sources[i - 1] ? ['[' + i + '] ' + sources[i - 1].url] : [])].join('\n\n');
};

export function Archive() {
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<ArchiveEntry>();
  const compose = useWorkspace(state => state.compose);
  const active = useWorkspace(state => Boolean(state.composition));
  const notify = useWorkspace(state => state.notify);
  const archive = useInfiniteQuery({
    queryKey: ['news', 'archive', query], initialPageParam: '',
    queryFn: ({ signal, pageParam }) => api<ArchivePage>(withQuery('/archive', { q: query, cursor: pageParam }), { signal }),
    getNextPageParam: page => page.next ?? undefined,
  });
  const remove = useNewsMutation<unknown, string>(id => '/drafts/' + id, 'DELETE', () => undefined);
  const entries = archive.data?.pages.flatMap(page => page.items) ?? [];
  return <div className="page-scroll"><div className="wide-page wire-archive">
    <header className="page-heading"><h1>اخبار تولیدشده</h1>
      <label className="news-search"><Search size={16} /><input aria-label="جستجو در اخبار تولیدشده" placeholder="جستجو در خبرها…" value={query} maxLength={200} onChange={e => setQuery(e.target.value)} /></label>
    </header>
    {active && <Button onClick={() => compose()}>ادامه نگارش خبر باز</Button>}
    {archive.isPending ? <Waiting /> : archive.isError ? <Failure error={archive.error} retry={archive.refetch} /> :
      !entries.length ? <Empty title={query ? 'خبری پیدا نشد' : 'هنوز خبری ذخیره نشده است'} /> :
      <section className="card">{entries.map(item => <article key={item.id}>
        {item.revision ? <img src={prefix + '/drafts/' + item.id + '/image/' + item.revision} alt="" loading="lazy" /> : <FilePenLine size={25} />}
        <button disabled={active} className="archive-title" onClick={() => compose([], item.id)}><b dir="auto">{item.headline}</b>
          <small>{datetime(item.updatedAt)} · {[...new Set(item.sources.map(r => sourceName(r.source)))].join('، ') || 'نگارش دستی'}</small></button>
        <div className="archive-actions">
          <IconButton label="پیش‌نمایش خبر" disabled={active} onClick={() => compose([], item.id, true)}><Eye size={16} /></IconButton>
          <IconButton label="ویرایش خبر" disabled={active} onClick={() => compose([], item.id)}><FilePenLine size={16} /></IconButton>
          <IconButton label="کپی متن" onClick={() => clipboard(textOf(item, item.sources), notify)}><Copy size={16} /></IconButton>
          <IconButton label="دریافت متن" onClick={() => downloadText(item.headline, textOf(item, item.sources))}><Download size={16} /></IconButton>
          <IconButton label="حذف خبر" disabled={active} onClick={() => { remove.reset(); setTarget(item); }}><Trash2 size={16} /></IconButton>
        </div>
      </article>)}</section>}
    {archive.hasNextPage && <Button disabled={archive.isFetchingNextPage} onClick={() => void archive.fetchNextPage()}>خبرهای بیشتر</Button>}
    <Modal open={Boolean(target)} onOpenChange={() => setTarget(undefined)} title="حذف خبر">
      <p>«{target?.headline}» همراه تصویر و تاریخچه نسخه‌ها حذف شود؟</p>
      {remove.error && <p className="error-text">{remove.error.message}</p>}
      <div className="dialog-actions"><Button onClick={() => setTarget(undefined)}>انصراف</Button>
        <Button variant="danger" disabled={remove.isPending} onClick={() => target && remove.mutate(target.id, { onSuccess: () => { setTarget(undefined); notify('خبر حذف شد'); } })}>حذف</Button></div>
    </Modal>
  </div></div>;
}

export default function NewsMaker({ session, visible, sync }: { session: Composition; visible: boolean; sync: (draft?: string) => void }) {
  const minimize = useWorkspace(state => state.minimize);
  const closeMaker = useWorkspace(state => state.closeMaker);
  const notify = useWorkspace(state => state.notify);
  const [saved, setSaved] = useState<Draft>();
  const [value, setValue] = useState<DraftText>(blank);
  const [ids, setIds] = useState(session.ids);
  const [picker, setPicker] = useState(!session.draft && !session.ids.length);
  const [query, setQuery] = useState('');
  const [tone, setTone] = useState('neutral');
  const [length, setLength] = useState('medium');
  const [instructions, setInstructions] = useState('');
  const [generateImage, setGenerateImage] = useState(false);
  const [writingMode, setMode] = useState<WritingMode>('standard');
  const [excerpts, setExcerpts] = useState<Record<string, string>>({});
  const photos = usePhotoOptions(ids, generateImage);
  const [history, setHistory] = useState(false);
  const [preview, setPreview] = useState(Boolean(session.preview));
  const [confirm, setConfirm] = useState<'close' | 'replace'>();
  const [message, setMessage] = useState('');
  const status = useStatus();
  const configured = Boolean(status.data?.aiConfigured);
  const id = saved?.id ?? session.draft;
  const image = useDraftImage(id);
  const initial = useNewsQuery<Draft>('/drafts/' + session.draft, 'draft/' + session.draft, Boolean(session.draft && !saved));
  const reports = useNewsQuery<ReportPage>(withQuery('/reports', { q: query }), 'pick/' + query, picker);
  const picked = useNewsQuery<Report[]>('/selected?ids=' + ids.join(','), 'pick-items/' + ids.join(','), !!ids.length);
  const suggestions = useNewsQuery<Suggestion[]>('/suggestions?ids=' + ids.join(','), 'suggest/' + ids.join(','), ids.length > 0 && ids.length < 12);
  const sources = ids.length ? picked.data ?? [] : [];
  const ready = ids.length === sources.length;
  const generation = useNewsMutation<Draft, ImageOptions & { writingMode: WritingMode; excerpts: { id: string; text: string }[]; sourceIds: string[]; tone: string; length: string; instructions: string; draftId?: string; generateImage: boolean }>('/drafts/generate');
  const save = useNewsMutation<Draft, DraftEdit & { sourceIds: string[] }>(id ? '/drafts/' + id : '/drafts', id ? 'PATCH' : 'POST');
  const busy = save.isPending || generation.isPending;
  const dirty = (['headline', 'lead', 'body'] as const).some(k => value[k] !== (saved ?? blank)[k])
    || Boolean(saved && ids.join() !== saved.sources.map(r => r.id).join())
    || Boolean(image.metadata && (image.metadata.caption !== image.data?.caption || image.metadata.alt !== image.data?.alt));
  const shown = visible && !session.minimized;
  function loadDraft(draft: Draft) {
    setSaved(draft);
    setMode(draft.writingMode ?? 'standard');
    setValue({ writingMode: draft.writingMode, headline: draft.headline, lead: draft.lead, body: draft.body, citations: draft.citations });
    setIds(draft.sources.map(r => r.id));
  }
  useEffect(() => { if (initial.data && !saved) loadDraft(initial.data); }, [initial.data, saved]);
  useEffect(() => {
    if (!session.ids.length) return;
    setIds(previous => [...new Set([...previous, ...session.ids])].slice(0, 12));
  }, [session.ids]);
  useEffect(() => {
    if (!dirty && !busy) return;
    const guard = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty, busy]);

  function changeSources(next: string[]) {
    if (next.length > 12) return;
    // References are one-based positions in the source list, including inline [n] markers.
    const remap = (index: number) => next.indexOf(ids[index - 1]) + 1;
    const renumber = (s: string) => s.replace(/\[(\d+)\]/g, (token, n) => {
      if (!ids[Number(n) - 1]) return token;
      const index = remap(Number(n));
      return index ? '[' + index + ']' : '';
    });
    setValue(v => ({ ...v, body: renumber(v.body), lead: renumber(v.lead), citations: v.citations.map(remap).filter(Boolean) }));
    setIds(next);
  }
  function complete(draft: Draft) {
    loadDraft(draft); sync(draft.id);
    setMessage('پیش‌نویس ذخیره شد');
    useWorkspace.setState({ composition: { draft: draft.id, minimized: false, ids: [] } });
  }
  function generate() {
    setMessage(''); setConfirm(undefined);
    generation.mutate({ sourceIds: ids, tone, length, instructions, draftId: id, writingMode, generateImage,
      excerpts: ids.filter(id => excerpts[id]?.trim()).map(id => ({ id, text: excerpts[id] })),
      ...(generateImage ? photos.options : {}) }, { onSuccess: complete });
  }
  function close() { closeMaker(); sync(undefined); }
  const citations = value.citations.length ? value.citations : ids.map((_, i) => i + 1);
  const content = { ...value, citations };
  const text = textOf(content, sources);
  const editorReady = !session.draft || saved;
  return <>
    {visible && session.minimized && <Button className="resume-maker" variant="primary" onClick={() => minimize(false)}>
      <FilePenLine size={16} />ادامه نگارش<span>{value.headline}</span></Button>}
    <Modal open={shown} title={id ? 'ویرایش خبر' : 'ایجاد خبر'} onOpenChange={open => {
      if (!open && !busy) { if (dirty) setConfirm('close'); else close(); }
    }} actions={<div className="maker-title-actions">
      {id && <Button variant="ghost" onClick={() => setHistory(true)}><History size={15} />تاریخچه نسخه‌ها</Button>}
      <IconButton label="کوچک‌سازی" disabled={busy} onClick={() => { minimize(true); sync(undefined); }}><Minus size={18} /></IconButton>
    </div>}>
      <div className="maker">
        {!editorReady ? initial.error ? <Failure error={initial.error} retry={initial.refetch} /> : <Waiting /> : <>
        <aside className="maker-material">
          <div className="material-head"><h3>منابع انتخاب‌شده · {number(ids.length)}</h3>
            <IconButton label="افزودن منبع" disabled={busy} onClick={() => setPicker(true)}><Plus size={17} /></IconButton></div>
          {picked.error && <Failure error={picked.error} retry={picked.refetch} />}
          {!ids.length && <Button onClick={() => setPicker(true)}>انتخاب از جریان خبر</Button>}
          {ids.map((sourceId, index) => {
            const r = sources.find(s => s.id === sourceId);
            return <div className="material-item" key={sourceId}>
              {r && <SourceMark source={r.source} size="small" />}
              <div><small>[{number(index + 1)}] {r && sourceName(r.source)} {r?.access === 'HEADLINE' && '· فقط تیتر'}</small>
                <a href={r?.url} dir="auto" target="_blank" rel="noreferrer">{r?.title ?? (picked.isPending ? 'در حال دریافت…' : 'منبع در دسترس نیست')}</a>
                {r?.access === 'HEADLINE' && <details className="source-excerpt"><summary>افزودن متن منبع</summary>
                  <textarea className="pasted-source" rows={4} maxLength={6000} dir="auto" value={excerpts[sourceId] ?? ''}
                    aria-label={'متن منبع ' + number(index + 1)} onChange={e => setExcerpts({ ...excerpts, [sourceId]: e.target.value })}
                    placeholder="اگر متن را وارد نکنید، خلاصه عمومی را از پیوند خبر می‌خوانیم." /></details>}
                {(r?.text || r?.summary) && <details className="source-excerpt"><summary>خواندن منبع</summary><p dir="auto">{r.text || r.summary}</p></details>}
              </div>
              <IconButton disabled={busy} label="حذف از منابع" onClick={() => changeSources(ids.filter(v => v !== sourceId))}><X size={14} /></IconButton>
            </div>;
          })}
          {ids.length >= 12 && <p className="muted">سقف انتخاب ۱۲ منبع است.</p>}
          <div className="maker-ai" inert={busy}>
            <strong>شیوه نگارش</strong>
            <div className="writing-modes" role="group" aria-label="شیوه نگارش">
              {(Object.keys(modes) as WritingMode[]).map(key =>
                <button type="button" key={key} aria-pressed={writingMode === key} disabled={busy}
                  onClick={() => setMode(key)}>{modes[key]}</button>)}
            </div>
            <small>{hints[writingMode]}</small>
            <details><summary>تنظیمات تولید<ChevronDown size={15} /></summary><div className="settings-content">
          <label>لحن<Select value={tone} onChange={event => setTone(event.target.value)}><option value="neutral">خبری و بی‌طرف</option><option value="formal">رسمی</option><option value="plain">ساده و روشن</option></Select></label>
          <label>طول خبر<Select value={length} onChange={event => setLength(event.target.value)}><option value="short">کوتاه</option><option value="medium">متوسط</option><option value="long">مفصل</option></Select></label>
          <label>دستور تکمیلی<textarea rows={4} value={instructions} maxLength={2000} onChange={event => setInstructions(event.target.value)} placeholder="نکته‌های مورد تأکید تحریریه" /></label>
            </div></details>
          <label className="check image-option"><input type="checkbox" checked={generateImage} disabled={generation.isPending}
            onChange={event => setGenerateImage(event.target.checked)} /><Image size={16} />تولید تصویر اصلی</label>
          {generateImage && <PhotoControls state={photos} />}
          {!configured && <p className="muted">اتصال هوش مصنوعی فعال نیست. می‌توانید دستی بنویسید.</p>}
          {configured && !ids.length && <p className="muted">برای تولید، یک منبع دارای متن یا خلاصه انتخاب کنید.</p>}
          <Button variant="primary" disabled={!configured || !ready || !ids.length || busy || (generateImage && photos.upload.isPending)}
            onClick={() => dirty && (value.headline || value.body) ? setConfirm('replace') : generate()}>
            <Sparkles size={16} />{generation.isPending ? 'در حال تولید…' : 'تولید با هوش مصنوعی'}</Button>
          </div>
          {Boolean(suggestions.data?.length) && <details open className="suggestions"><summary>پوشش مرتبط · منابع پیشنهادی</summary>
            {suggestions.data?.map(({ report, reason }) => <button key={report.id} disabled={busy} onClick={() => changeSources([...ids, report.id])}>
              <span><small>{sourceName(report.source)} · {reason}</small><b dir="auto">{report.title}</b></span><Plus size={15} /></button>)}
          </details>}
        </aside>
        <fieldset className="draft-output maker-writing" disabled={busy} inert={busy}>
          <label>تیتر<input value={value.headline} maxLength={400} onChange={event => setValue({ ...value, headline: event.target.value })} /></label>
            {id && <ImageEditor sourceIds={saved?.sources.map(s => s.id) ?? []} key={id} image={image} configured={Boolean(status.data?.aiConfigured)} />}
            <label>لید<textarea rows={3} value={value.lead} maxLength={4000} onChange={event => setValue({ ...value, lead: event.target.value })} /></label>
            <label>متن خبر</label><Suspense fallback={<Waiting compact />}><DraftEditor body={value.body} change={body => setValue(previous => ({ ...(previous ?? value), body }))} /></Suspense>
          {sources.length > 0 && <div className="draft-citations"><b>ارجاع‌های منبع</b>{citations.map(i => {
            const report = sources[i - 1];
            return report && <a key={i} href={report.url} target="_blank" rel="noreferrer">[{number(i)}] <span dir="auto">{report.title}</span></a>;
          })}</div>}
        </fieldset>
        <div className="maker-actions">
          {(save.error || generation.error) ? <span className="error-text">{save.error?.message ?? generation.error?.message}</span> :
            <span role="status">{dirty ? 'تغییرات ذخیره نشده' : message}</span>}
          <Button disabled={!value.body} onClick={() => clipboard(text, setMessage)}><Copy size={15} />کپی متن</Button>
          <Button disabled={!value.body} onClick={() => downloadText(value.headline, text)}><Download size={15} />دریافت متن</Button>
          <Button disabled={!value.headline && !value.body} onClick={() => setPreview(true)}><Eye size={16} />پیش‌نمایش خبر</Button>
          <Button variant="primary" disabled={!value.headline.trim() || !value.body.trim() || busy || !ready}
            onClick={() => save.mutate({ ...content, sourceIds: ids, image: image.metadata }, { onSuccess: complete })}>
            <Check size={16} />{id ? 'ذخیره ویرایش' : 'ذخیره خبر'}</Button>
        </div>
        </>}
      </div>
    </Modal>
    <Modal open={shown && picker} onOpenChange={setPicker} title="انتخاب گزارش‌ها">
      <label className="picker-search"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="جستجو در جریان خبر…" aria-label="جستجو در منابع انتخابی" /></label>
      <div className="selection-checklist tall">{reports.error ? <Failure error={reports.error} retry={reports.refetch} /> : reports.isPending ? <Waiting compact /> :
        reports.data.items.length ? reports.data.items.map(report => <label key={report.id}>
          <input type="checkbox" disabled={ids.length >= 12 && !ids.includes(report.id)} checked={ids.includes(report.id)}
            onChange={() => changeSources(ids.includes(report.id) ? ids.filter(id => id !== report.id) : [...ids, report.id])} />
          <span dir="auto">{sourceName(report.source)} · {report.title}</span>
        </label>) : <Empty title="گزارشی پیدا نشد" />}</div>
      <div className="dialog-actions"><Button variant="primary" onClick={() => setPicker(false)}>{ids.length ? 'تأیید انتخاب · ' + number(ids.length) : 'نگارش دستی'}</Button></div>
    </Modal>
    <Modal open={shown && preview && Boolean(editorReady)} onOpenChange={setPreview} title="پیش‌نمایش خبر">
      <ArticlePreview value={content} draft={{ sources }} image={image} />
    </Modal>
    <Modal open={shown && Boolean(confirm)} onOpenChange={() => setConfirm(undefined)} title="تغییرات ذخیره نشده">
      <p>{confirm === 'replace' ? 'تولید خبر، نوشته فعلی را جایگزین می‌کند.' : 'با بستن این پنجره، تغییرات ذخیره‌نشده از دست می‌روند.'}</p>
      <div className="dialog-actions">
        <Button onClick={() => setConfirm(undefined)}>ادامه ویرایش</Button>
        <Button variant="danger" onClick={confirm === 'replace' ? generate : close}>{confirm === 'replace' ? 'جایگزینی متن' : 'بستن بدون ذخیره'}</Button>
      </div>
    </Modal>
    <Modal open={shown && history} onOpenChange={setHistory} title="تاریخچه نسخه‌ها">
      <div className="modal-list">{saved?.versions.map((version, index) => <details key={version.id}><summary>{number(saved.versions.length - index)} · {datetime(version.createdAt)} · {modes[version.content.writingMode ?? 'standard']} · {version.content.headline}</summary>
        <p dir="auto">{version.content.lead}</p><p dir="auto">{version.content.body}</p></details>)}</div>
    </Modal>
  </>;
}
