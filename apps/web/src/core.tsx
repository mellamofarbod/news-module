import * as Dialog from '@radix-ui/react-dialog';
import { AlertCircle, Check, ChevronDown, FileText, LoaderCircle, X } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Preferences } from '@newsroom/shared';

const num = new Intl.NumberFormat('fa-IR');
const day = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'short' });
const tehranTime = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const number = (value: number) => num.format(value);
export const time = (date: string | Date | null) => date ? tehranTime.format(new Date(date)) : '—';
export const dateLabel = (date: string | Date) => day.format(new Date(date));
export const datetime = (date: string | null) => date ? shortDay.format(new Date(date)) + ' · ' + time(date) : 'زمان نامشخص';
export const labelKind: Record<string, string> = { LOCAL: 'رسانه‌های داخلی', SOCIAL: 'شبکه‌های اجتماعی', INTERNATIONAL: 'رسانه‌های خارجی', DISCOVERY: 'کشف منابع', WORLD: 'نمای جهان', TRENDS: 'روند جستجو', MANUAL: 'ثبت دستی' };
export const labelRegion: Record<string, string> = { IR: 'ایران', US: 'آمریکا', GB: 'بریتانیا', AE: 'امارات' };
export const evidenceLabel: Record<string, string> = { ATTRIBUTION: 'ارجاع مستقیم', FORWARD: 'بازنشر تلگرام', SIMILARITY: 'شباهت متنی', EDITOR: 'انتخاب تحریریه' };

export interface Composition { draft?: string; ids: string[]; minimized: boolean; preview?: boolean }
type WorkspaceState = {
  reading?: string;
  setReading: (id?: string) => void;
  composition?: Composition;
  compose: (ids?: string[], draft?: string, preview?: boolean) => void;
  minimize: (minimized: boolean) => void;
  closeMaker: () => void;
  preferences: Preferences; update: (value: Partial<Preferences>) => void;
  selection: string[]; toggleSelection: (id: string) => void; setSelection: (ids: string[]) => void;
  toast: string; notify: (value: string) => void; focus: boolean; toggleFocus: () => void;
};

export const useWorkspace = create<WorkspaceState>()(persist(set => ({
  preferences: { density: 'comfortable', feedWidth: 372, navCollapsed: false,
    imageModel: 'sunburst', imageStyle: 'photo', imageQuality: 'high', autoReference: true, liveImageSearch: true, imageRatio: 'wide' },
  update: value => set(state => ({ preferences: { ...state.preferences, ...value } })),
  setReading: reading => set({ reading }),
  compose: (ids, draft, preview) => set(state => {
    const current = state.composition;
    if (current) {
      if (draft && draft !== current.draft) return { toast: 'ابتدا خبر باز را ذخیره کنید و ببندید.' };
      return { composition: { ...current, minimized: false, ids: ids ?? [] } };
    }
    const selected = ids ?? (state.selection.length ? state.selection : state.reading ? [state.reading] : []);
    return { composition: { ids: selected.slice(0, 12), draft, minimized: false, preview } };
  }),
  minimize: minimized => set(state => ({ composition: state.composition && { ...state.composition, minimized, ids: [] } })),
  closeMaker: () => set({ composition: undefined, selection: [] }),
  selection: [],
  toggleSelection: id => set(state => ({ selection: state.selection.includes(id) ? state.selection.filter(item => item !== id) : [...state.selection, id].slice(0, 12) })),
  setSelection: selection => set({ selection }),
  toast: '',
  notify: value => {
    set({ toast: value });
    window.setTimeout(() => set(state => state.toast === value ? { toast: '' } : {}), 3400);
  },
  focus: false,
  toggleFocus: () => set(state => ({ focus: !state.focus })),
}), { name: 'newsroom-workspace', partialize: state => ({ preferences: state.preferences }) }));

export function Button({ className = '', variant = 'default', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'ghost' | 'danger' }) {
  return <button type="button" className={['button', 'button-' + variant, className].join(' ')} {...props}>{children}</button>;
}

export function IconButton({ label, children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" className={'icon-button ' + className} aria-label={label} title={label} {...props}>{children}</button>;
}

export function Select({ children, className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <span className={'select ' + className}><select {...props}>{children}</select><ChevronDown size={14} aria-hidden /></span>;
}

export function Empty({ title = 'موردی پیدا نشد', description, action, icon = <FileText size={23} /> }: { title?: string; description?: string; action?: ReactNode; icon?: ReactNode }) {
  return <div className="empty"><span className="empty-icon">{icon}</span><h3>{title}</h3>{description && <p>{description}</p>}{action}</div>;
}

export function Waiting({ compact = false }: { compact?: boolean }) {
  return <div className={'waiting ' + (compact ? 'waiting-inline' : '')} role="status"><LoaderCircle size={18} className="spin" /><span>در حال دریافت اطلاعات…</span></div>;
}

export function Failure({ error, retry }: { error?: Error | null; retry?: () => unknown }) {
  return <Empty icon={<AlertCircle size={22} />} title="دریافت اطلاعات ممکن نشد" description={error?.message}
    action={retry && <Button onClick={() => void retry()}>تلاش دوباره</Button>} />;
}

export function Modal({ open, onOpenChange, title, description, children, actions }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; children: ReactNode; actions?: ReactNode;
}) {
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal>
    <Dialog.Overlay className="dialog-overlay" />
    <Dialog.Content dir="rtl" className="dialog-content" {...(!description ? { 'aria-describedby': undefined } : {})}>
      <div className="dialog-heading"><Dialog.Title>{title}</Dialog.Title>{actions}<Dialog.Close asChild><IconButton label="بستن"><X size={18} /></IconButton></Dialog.Close></div>
      {description && <Dialog.Description>{description}</Dialog.Description>}
      {children}
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}

export function Toast() {
  const toast = useWorkspace(state => state.toast);
  return toast ? <div className="toast" role="status"><Check size={17} />{toast}</div> : null;
}

export function downloadText(title: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = (title.replace(/[\\/:*?"<>|]/g, '').slice(0, 70) || 'پیش‌نویس') + '.txt';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
