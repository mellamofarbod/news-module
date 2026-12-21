import { useState } from 'react';
import { Bookmark, Check, CircleDot, ExternalLink, Eye, Plus, Square } from 'lucide-react';
import type { Report } from '@newsroom/shared';
import { Button, IconButton, number, time, useWorkspace } from './core';
import { SourceMark, sourceName } from './source-navigation';

export function ChannelMessage({ report, selected, select, onState }: {
  report: Report; selected: boolean; select: () => void; onState: (data: { bookmarked?: boolean; read?: boolean }) => void;
}) {
  const compose = useWorkspace(state => state.compose);
  const [broken, setBroken] = useState(false);
  const video = report.media.find(url => url !== report.imageUrl && /^https?:/.test(url));
  return <article className={'channel-message ' + (selected ? 'checked' : '')}>
    <header><SourceMark source={report.source} size="small" /><strong>{sourceName(report.source)}</strong>
      {!report.read && <span className="unread-dot" title="خوانده‌نشده" />}
      <time dir="ltr">{time(report.sortAt)}</time>
      <IconButton label="انتخاب پیام" aria-pressed={selected} onClick={select}>{selected ? <Check size={16} /> : <Square size={16} />}</IconButton>
    </header>
    {report.forwardLabel && <small>بازنشر از {report.forwardLabel}</small>}
    {!broken && (video ? <video controls preload="none" poster={report.imageUrl ?? undefined} src={video} onError={() => setBroken(true)} />
      : report.imageUrl && <img loading="lazy" referrerPolicy="no-referrer" src={report.imageUrl} onError={() => setBroken(true)} alt="" />)}
    {broken && <small>رسانه را در پیام اصلی ببینید.</small>}
    <p dir="auto">{report.text || report.summary || report.title}</p>
    <footer>
      <Button onClick={() => compose([report.id])}><Plus size={14} />ایجاد خبر</Button>
      <IconButton label={report.bookmarked ? 'حذف نشان' : 'نشان‌کردن پیام'} onClick={() => onState({ bookmarked: !report.bookmarked })}>
        <Bookmark size={16} fill={report.bookmarked ? 'currentColor' : 'none'} /></IconButton>
      <IconButton label={report.read ? 'علامت‌گذاری به عنوان خوانده‌نشده' : 'علامت‌گذاری به عنوان خوانده‌شده'} onClick={() => onState({ read: !report.read })}>
        <CircleDot size={15} /></IconButton>
      {report.engagementViews != null && <small><Eye size={14} />{number(report.engagementViews)}</small>}
      <a href={report.url} target="_blank" rel="noreferrer" onClick={() => onState({ read: true })}>پیام اصلی<ExternalLink size={13} /></a>
    </footer>
  </article>;
}
