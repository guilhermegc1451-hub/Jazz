import { useMemo, useState } from 'react';
import { Dropzone } from '../../components/Dropzone';
import { Library, Trash2 } from 'lucide-react';
import { Button, Field, FormModal, Modal, Segmented, Thumb, Empty } from '../../components/ui';
import { isoDateTime, matches } from '../../lib/format';
import { readImageMeta } from '../../lib/image';
import { MEDIA_CATEGORY_LABEL, PUBLICATION_STATUS_LABEL } from '../../lib/labels';
import { attempt, useStore } from '../../lib/store';
import { MEDIA_CATEGORIES, PUBLICATION_FORMATS, PUBLICATION_STATUSES, type MediaCategory, type MediaItem, type Publication, type PublicationFormat, type PublicationStatus } from '../../lib/types';
import { FORMAT_LABEL } from './PubThumb';

/** Upload files into the media library; returns the created media items. */
export function useMediaUpload() {
  const { upload, create } = useStore();
  return async (files: File[], category: MediaCategory): Promise<MediaItem[]> => {
    const out: MediaItem[] = [];
    for (const f of files) {
      const ok = await attempt(async () => {
        const meta = await readImageMeta(f);
        if (!meta) throw new Error(`Não foi possível ler “${f.name}”.`);
        const path = await upload(f);
        out.push(
          await create(
            'marketing_media',
            { name: f.name.replace(/\.[^.]+$/, ''), category, path, mime: f.type, size: f.size, width: meta.width, height: meta.height, tags: '' },
            { silent: true },
          ),
        );
      });
      if (!ok) continue;
    }
    return out;
  };
}

export function MediaPicker({ onPick, onClose, defaultCategory = 'posts' }: { onPick: (m: MediaItem) => void; onClose: () => void; defaultCategory?: MediaCategory }) {
  const { data } = useStore();
  const [cat, setCat] = useState<MediaCategory | 'all'>('all');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const uploadMedia = useMediaUpload();
  const items = useMemo(
    () =>
      data.marketing_media
        .filter((m) => (cat === 'all' || m.category === cat) && matches(q, m.name, m.tags))
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [data.marketing_media, cat, q],
  );
  return (
    <Modal title="Escolher da biblioteca" onClose={onClose} size="wide">
      <div className="toolbar" style={{ margin: 0 }}>
        <input className="input" style={{ maxWidth: 240, height: 34 }} placeholder="Buscar imagem…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select" value={cat} onChange={(e) => setCat(e.target.value as MediaCategory | 'all')}>
          <option value="all">Todas as categorias</option>
          {MEDIA_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {MEDIA_CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
      </div>
      <Dropzone
        compact
        crop
        label={busy ? 'Enviando…' : 'Enviar nova imagem para a biblioteca'}
        onFiles={async (files) => {
          setBusy(true);
          const created = await uploadMedia(files, cat === 'all' ? defaultCategory : cat);
          setBusy(false);
          if (created.length === 1) {
            onPick(created[0]);
            onClose();
          }
        }}
        multiple
      />
      {items.length === 0 ? (
        <Empty icon={<Library />} title="Nenhuma imagem" text="Envie imagens para reutilizá-las em publicações." />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8 }}>
          {items.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                onPick(m);
                onClose();
              }}
              style={{ padding: 0, border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden', background: 'none', cursor: 'pointer', textAlign: 'left' }}
            >
              <Thumb path={m.path} ratio="1 / 1" />
              <div className="truncate" style={{ fontSize: 11.5, padding: '5px 7px', color: 'var(--text-2)' }}>
                {m.name}
              </div>
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}

export interface PublicationDraft {
  title: string;
  caption: string;
  category: string;
  status: PublicationStatus;
  date: string;
  time: string;
  media_path: string | null;
  media_width: number | null;
  media_height: number | null;
  format: PublicationFormat;
}

export function draftFrom(p?: Partial<Publication>, date?: string): PublicationDraft {
  const now = isoDateTime(new Date());
  const at = p?.scheduled_at || `${date || now.slice(0, 10)}T${date ? '10:00' : now.slice(11, 16)}`;
  return {
    title: p?.title || '',
    caption: p?.caption || '',
    category: p?.category || '',
    status: p?.status || 'planejado',
    date: at.slice(0, 10),
    time: at.slice(11, 16),
    media_path: p?.media_path ?? null,
    media_width: p?.media_width ?? null,
    media_height: p?.media_height ?? null,
    format: p?.format ?? 'feed',
  };
}

export function PublicationForm({ publication, initialDate, preset, onClose }: { publication?: Publication; initialDate?: string; preset?: Partial<Publication>; onClose: () => void }) {
  const { data, create, update, schema } = useStore();
  const hasFormat = !schema.missingColumns.marketing_publications?.includes('format');
  const [d, setD] = useState<PublicationDraft>(() => draftFrom(publication || preset, initialDate));
  const [picker, setPicker] = useState(false);
  const [uploading, setUploading] = useState(false);
  const uploadMedia = useMediaUpload();
  const categories = useMemo(() => [...new Set(data.marketing_publications.map((p) => p.category).filter(Boolean))].sort(), [data.marketing_publications]);
  const set = <K extends keyof PublicationDraft>(k: K, v: PublicationDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const useMedia = (m: MediaItem) => setD((x) => ({ ...x, media_path: m.path, media_width: m.width, media_height: m.height }));

  const submit = () =>
    attempt(async () => {
      const row = {
        title: d.title.trim(),
        caption: d.caption,
        category: d.category.trim(),
        status: d.status,
        scheduled_at: `${d.date}T${d.time || '00:00'}`,
        media_path: d.media_path,
        media_width: d.media_width,
        media_height: d.media_height,
        format: d.format,
      };
      if (publication) await update('marketing_publications', publication.id, row);
      else await create('marketing_publications', row);
    });

  return (
    <FormModal title={publication ? 'Editar publicação' : 'Nova publicação'} onClose={onClose} onSubmit={submit} size="wide">
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 220px) minmax(0, 1fr)', gap: 18 }} className="pub-form">
        <div className="stack" style={{ gap: 8 }}>
          {d.media_path ? (
            <Thumb path={d.media_path} ratio="3 / 4" style={{ borderRadius: 8, border: '1px solid var(--border)' }} />
          ) : (
            <Dropzone
              crop
              label={uploading ? 'Enviando…' : 'Enviar, colar ou arrastar imagem'}
              onFiles={async (files) => {
                setUploading(true);
                const [m] = await uploadMedia(files, 'posts');
                setUploading(false);
                if (m) useMedia(m);
              }}
            />
          )}
          <div className="row">
            <Button size="sm" icon={<Library />} onClick={() => setPicker(true)}>
              Biblioteca
            </Button>
            {d.media_path && (
              <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => setD((x) => ({ ...x, media_path: null, media_width: null, media_height: null }))}>
                Remover
              </Button>
            )}
          </div>
        </div>
        <div className="stack">
          <Field label="Título">
            <input className="input" autoFocus value={d.title} onChange={(e) => set('title', e.target.value)} placeholder="Ex.: Promoção de deck de madeira" maxLength={140} />
          </Field>
          <Field label={`Legenda · ${d.caption.length}/2200`}>
            <textarea className="textarea" rows={5} value={d.caption} maxLength={2200} onChange={(e) => set('caption', e.target.value)} placeholder="Texto que acompanha a publicação" />
          </Field>
          <div className="grid-2">
            <Field label="Data">
              <input className="input" type="date" value={d.date} onChange={(e) => set('date', e.target.value)} required />
            </Field>
            <Field label="Horário">
              <input className="input" type="time" value={d.time} onChange={(e) => set('time', e.target.value)} />
            </Field>
            <Field label="Categoria">
              <input className="input" list="pub-categories" value={d.category} onChange={(e) => set('category', e.target.value)} placeholder="Ex.: Produtos, Institucional" maxLength={40} />
              <datalist id="pub-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            {hasFormat && (
              <Field label="Formato" group>
                <div data-testid="pub-format">
                  <Segmented value={d.format} onChange={(v) => set('format', v)} options={PUBLICATION_FORMATS.map((f) => ({ value: f, label: FORMAT_LABEL[f] }))} />
                </div>
              </Field>
            )}
            <Field label="Status" group>
              <Segmented value={d.status} onChange={(v) => set('status', v)} options={PUBLICATION_STATUSES.map((s) => ({ value: s, label: PUBLICATION_STATUS_LABEL[s] }))} />
            </Field>
          </div>
        </div>
      </div>
      {picker && <MediaPicker onPick={useMedia} onClose={() => setPicker(false)} />}
    </FormModal>
  );
}

