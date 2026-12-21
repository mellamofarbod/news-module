import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, ImagePlus, Image as ImageIcon, LoaderCircle, RefreshCw, Trash2 } from 'lucide-react';
import type { Draft, DraftText, LeadImage, ImageOptions } from '@newsroom/shared';
import { api, prefix, useNewsMutation } from './api';
import { PhotoControls, usePhotoOptions } from './photo-controls';
import { Button, IconButton, Modal, number, useWorkspace } from './core';

type Metadata = { revision: string; caption: string; alt: string };
export type DraftEdit = DraftText & { image?: Metadata };

export function useDraftImage(id?: string) {
  const path = '/drafts/' + id + '/image';
  const ratio = useWorkspace(state => state.preferences.imageRatio);
  const [edits, setEdits] = useState<Metadata>();
  const query = useQuery({
    queryKey: ['news', path], enabled: Boolean(id),
    queryFn: ({ signal }) => api<LeadImage>(path, { signal }),
    refetchInterval: query => query.state.data?.status === 'pending' ? 2000 : false,
  });
  const data = query.data;
  const metadata = data?.revision
    ? edits?.revision === data.revision ? edits : { revision: data.revision, caption: data.caption, alt: data.alt }
    : undefined;
  return {
    path, data, metadata, setEdits, ratio, query,
    src: metadata ? prefix + path + '/' + metadata.revision : undefined,
  };
}
type ImageState = ReturnType<typeof useDraftImage>;

function Picture({ image }: { image: ImageState }) {
  return <>
    {image.src && <img className={'draft-picture ' + image.ratio} src={image.src} alt={image.metadata?.alt || ''} />}
    {image.data?.status === 'pending' && <div className="image-progress" role="status">
      <LoaderCircle size={17} className="spin" />در حال تولید تصویر…
    </div>}
  </>;
}

export function ImageEditor({ image, configured, sourceIds }: { sourceIds: string[]; image: ImageState; configured: boolean }) {
  const { data, path, metadata, setEdits, query } = image;
  const [showPrompt, setShowPrompt] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [confirm, setConfirm] = useState(false);
  const photos = usePhotoOptions(sourceIds, showPrompt);
  const generate = useNewsMutation<LeadImage, ImageOptions & { prompt?: string }>(path);
  const remove = useNewsMutation<LeadImage, undefined>(path, 'DELETE');
  const busy = data?.status === 'pending' || generate.isPending || remove.isPending;
  const error = generate.error ?? remove.error ?? query.error;
  if (!data && !error) return null;
  const action = data?.status === 'failed' ? 'تلاش دوباره' : metadata ? 'تولید دوباره' : 'تولید تصویر';
  return <section className="image-panel" aria-label="تصویر اصلی">
    <div className="image-tools">
      <strong><ImageIcon size={16} />تصویر اصلی</strong>
      {metadata && <a className="button button-ghost" download="lead.png" href={image.src}><Download size={15} />دریافت تصویر</a>}
      {data && !busy && <Button disabled={!configured} onClick={() => {
        setPrompt(data.prompt); generate.reset(); setShowPrompt(true);
      }}>{metadata ? <RefreshCw size={14} /> : <ImagePlus size={15} />}{action}</Button>}
      {data && data.status !== 'empty' && <IconButton label="حذف تصویر" disabled={remove.isPending} onClick={() => setConfirm(true)}><Trash2 size={15} /></IconButton>}
    </div>
    <Picture image={image} />
    {data?.provenance?.method === 'fallback' && <small className="muted">عکس مرجع در دسترس نبود. تصویر فقط با شرح متنی ساخته شد.</small>}
    {data?.error && <p className="error-text" role="alert">{data.error}</p>}
    {error && !showPrompt && <p className="error-text">{error.message}</p>}
    {query.isError && <Button onClick={() => void query.refetch()}>بررسی وضعیت تصویر</Button>}
    {metadata && <div className="image-fields">
      <label>زیرنویس تصویر<input placeholder="اختیاری" maxLength={500} value={metadata.caption}
        onChange={event => setEdits({ ...metadata, caption: event.target.value })} /></label>
      <label>متن جایگزین<input placeholder="توصیف کوتاه تصویر" maxLength={500} value={metadata.alt}
        onChange={event => setEdits({ ...metadata, alt: event.target.value })} /></label>
    </div>}
    <Modal title={metadata ? 'تولید دوباره تصویر' : 'تولید تصویر اصلی'} open={showPrompt} onOpenChange={setShowPrompt}>
      <div className="form-stack">
        <PhotoControls state={photos} />
        <label>شرح تصویر به انگلیسی<textarea dir="ltr" value={prompt} rows={5} maxLength={2000}
          onChange={event => setPrompt(event.target.value)} /></label>
        <p className="muted">اگر این کادر خالی باشد، شرح تصویر از آخرین متن ذخیره‌شده ساخته می‌شود.</p>
        {metadata && <p>با آماده شدن تصویر تازه، تصویر قبلی و توضیحاتش جایگزین می‌شوند.</p>}
        {generate.error && <p className="error-text">{generate.error.message}</p>}
        <div className="dialog-actions"><Button onClick={() => setShowPrompt(false)}>انصراف</Button>
          <Button variant="primary" disabled={busy || photos.upload.isPending} onClick={() => generate.mutate({ ...photos.options, prompt: prompt.trim() || undefined },
            { onSuccess: () => setShowPrompt(false) })}>شروع تولید</Button></div>
      </div>
    </Modal>
    <Modal title="حذف تصویر اصلی" open={confirm} onOpenChange={setConfirm}>
      <p>تصویر و توضیحات آن حذف می‌شوند. متن خبر باقی می‌ماند.</p>
      {remove.error && <p className="error-text">{remove.error.message}</p>}
      <div className="dialog-actions"><Button onClick={() => setConfirm(false)}>انصراف</Button>
        <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(undefined,
          { onSuccess: () => setConfirm(false) })}>حذف</Button></div>
    </Modal>
  </section>;
}

export function cleanPublication(value: DraftText) {
  if (value.writingMode !== 'attributed') return value;
  const clean = (text: string) => text.replace(/[ \t]*\[[\d۰-۹٠-٩ ,،–-]+\]/g, '').trim();
  return { ...value, headline: clean(value.headline), lead: clean(value.lead), body: clean(value.body), citations: [] };
}

export function ArticlePreview({ value: raw, draft, image }: { value: DraftText; draft: Pick<Draft, 'sources'>; image: ImageState }) {
  const value = cleanPublication(raw);
  return <article className="article-preview" dir="rtl">
    <h1 dir="auto">{value.headline}</h1>
    {(image.src || image.data?.status === 'pending') && <figure>
      <Picture image={image} />
      {image.metadata?.caption && <figcaption dir="auto">{image.metadata.caption}</figcaption>}
    </figure>}
    {value.lead && <p className="preview-lead" dir="auto">{value.lead}</p>}
    {value.body.split(/\n{2,}/).map((paragraph, i) => <p dir="auto" key={i}>{paragraph}</p>)}
    {value.citations.length > 0 && <footer className="draft-citations"><b>منابع</b>{value.citations.map(index => {
      const source = draft.sources[index - 1];
      return source && <a key={index} href={source.url} target="_blank" rel="noreferrer">
        [{number(index)}] <span dir="auto">{source.title}</span></a>;
    })}</footer>}
  </article>;
}
