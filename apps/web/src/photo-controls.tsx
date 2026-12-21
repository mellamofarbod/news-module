import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import type { ImagePreferences, PhotoReference } from '@newsroom/shared';
import { api, useNewsMutation } from './api';
import { Button, Select, useWorkspace } from './core';

const origins = { selected: 'منبع انتخابی', related: 'گزارش مرتبط', search: 'جست‌وجوی خبر', upload: 'عکس شما' };

export function usePhotoOptions(ids: string[], enabled: boolean) {
  const preferences = useWorkspace(s => s.preferences);
  const [model, setModel] = useState<ImagePreferences['imageModel']>();
  const [choice, setChoice] = useState<{ key: string; value: string }>();
  const key = ids.join(',');
  const selection = choice?.key === key ? choice.value : preferences.autoReference ? 'auto' : 'none';
  const choose = (value: string) => setChoice({ key, value });
  const results = useQuery({
    queryKey: ['photos', key, preferences.liveImageSearch], enabled: enabled && !!key && selection !== 'none',
    queryFn: ({ signal }) => api<PhotoReference[]>('/photo-references?ids=' + encodeURIComponent(key), { signal }),
    staleTime: 20 * 60_000, retry: false,
  });
  const upload = useNewsMutation<PhotoReference, FormData>('/photo-references', 'POST', undefined, false);
  const photos = [...(upload.data ? [upload.data] : []), ...(results.data ?? [])];
  const selected = photos.find(p => p.id === selection);
  const current = selection === 'none' ? undefined : selected ?? results.data?.[0];
  const options = { imageModel: model ?? preferences.imageModel, referenceId: current?.id ?? (selection === 'none' ? 'none' : 'auto') };
  return { choose, selection, options, current, results, setModel, photos, upload };
}

export function PhotoControls({ state }: { state: ReturnType<typeof usePhotoOptions> }) {
  const { choose, selection, options, current, results, setModel, photos, upload } = state;
  const file = useRef<HTMLInputElement>(null);
  const [sizeError, setSizeError] = useState(false);
  return <div className="photo-controls">
    <label>مدل تصویر<Select value={options.imageModel} onChange={e => setModel(e.target.value as ImagePreferences['imageModel'])}>
      <option value="sunburst">Astra + Sunburst</option><option value="flare">Astra + Flare</option>
    </Select></label>
    <label>عکس مرجع<Select value={selection === 'none' || selection === 'auto' ? selection : current?.id ?? 'auto'}
      onChange={e => choose(e.target.value)}>
      <option value="auto">انتخاب خودکار</option>
      {photos.map((photo, i) => <option key={photo.id} value={photo.id}>{i + 1} · {photo.publisher} · {origins[photo.origin]}</option>)}
      <option value="none">فقط شرح تصویر</option>
    </Select></label>
    {results.data && !current && selection !== 'none' && <button type="button" className="refresh-photos" disabled={results.isFetching}
      onClick={() => { choose('auto'); void results.refetch(); }}>{results.isFetching ? 'در حال جست‌وجو…' : 'جست‌وجوی دوباره'}</button>}
    {current ? <div className="photo-sample">
      <img alt="پیش‌نمایش عکس مرجع" src={current.thumbnail} />
      <span>{current.url ? <a target="_blank" rel="noreferrer" href={current.url}>{current.publisher}</a> : current.publisher}
        <small>{origins[current.origin]}</small></span>
    </div> : selection !== 'none' && <small role="status">{results.isFetching ? 'در حال یافتن عکس مرجع…' :
      'عکسی پیدا نشد. می‌توانید عکس بارگذاری کنید یا فقط از شرح تصویر استفاده کنید.'}</small>}
    {photos.length > 1 && selection !== 'none' && <div className="photo-strip">{photos.map((p, i) =>
      <button type="button" key={p.id} aria-pressed={current?.id === p.id} title={p.publisher} onClick={() => choose(p.id)}>
        <img src={p.thumbnail} alt={'عکس ' + (i + 1) + ' از ' + p.publisher} /></button>)}</div>}
    <input hidden ref={file} type="file" accept="image/jpeg,image/png,image/webp" aria-label="انتخاب فایل عکس مرجع"
      onChange={e => {
        const image = e.target.files?.[0];
        e.target.value = '';
        if (!image) return;
        setSizeError(image.size > 8_388_608);
        if (image.size > 8_388_608) return;
        const form = new FormData();
        form.append('file', image);
        upload.mutate(form, { onSuccess: p => choose(p.id) });
      }} />
    <Button disabled={upload.isPending} onClick={() => file.current?.click()}><Upload size={14} />بارگذاری عکس مرجع</Button>
    {(sizeError || upload.error) && <small className="error-text">{sizeError ? 'حداکثر حجم عکس ۸ مگابایت است.' : upload.error?.message}</small>}
  </div>;
}
