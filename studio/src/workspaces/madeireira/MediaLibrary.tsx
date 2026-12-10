import { useMemo, useState } from 'react';
import { Dropzone } from '../../components/Dropzone';
import { Download, Images, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, confirmDialog, Empty, Field, Modal, PageHeader, SearchInput, Thumb, useFileUrl } from '../../components/ui';
import { fileSize, fmtDate, matches } from '../../lib/format';
import { useOpenParam } from '../../lib/hooks';
import { orientation } from '../../lib/image';
import { MEDIA_CATEGORY_LABEL } from '../../lib/labels';
import { attempt, useStore } from '../../lib/store';
import { MEDIA_CATEGORIES, type MediaCategory, type MediaItem } from '../../lib/types';
import { PublicationForm, useMediaUpload } from './shared';

export function MediaLibrary() {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<MediaCategory | 'all'>('all');
  const [orient, setOrient] = useState<'all' | 'retrato' | 'quadrado' | 'paisagem'>('all');
  const [uploadCat, setUploadCat] = useState<MediaCategory>('posts');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<MediaItem | null>(null);
  const [usePub, setUsePub] = useState<MediaItem | null>(null);
  const uploadMedia = useMediaUpload();

  useOpenParam((id) => {
    const m = data.marketing_media.find((x) => x.id === id);
    if (m) setOpen(m);
  });

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    data.marketing_media.forEach((m) => (c[m.category] = (c[m.category] || 0) + 1));
    return c;
  }, [data.marketing_media]);
  const items = useMemo(
    () =>
      data.marketing_media
        .filter((m) => (cat === 'all' || m.category === cat) && (orient === 'all' || orientation(m.width, m.height) === orient) && matches(q, m.name, m.tags, MEDIA_CATEGORY_LABEL[m.category]))
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [data.marketing_media, cat, orient, q],
  );
  const totalSize = data.marketing_media.reduce((a, m) => a + m.size, 0);

  return (
    <>
      <PageHeader title="Biblioteca de Mídia" subtitle={`${data.marketing_media.length} arquivos · ${fileSize(totalSize)}`} />
      <div className="media-upload">
        <Dropzone
          multiple
          crop
          label={busy ? 'Enviando…' : `Enviar imagens para ${MEDIA_CATEGORY_LABEL[uploadCat]}`}
          onFiles={async (f) => {
            setBusy(true);
            const created = await uploadMedia(f, uploadCat);
            setBusy(false);
            if (created.length) toast.success(`${created.length} ${created.length === 1 ? 'imagem enviada' : 'imagens enviadas'}`);
          }}
        />
        <Field label="Categoria do envio">
          <select className="select" value={uploadCat} onChange={(e) => setUploadCat(e.target.value as MediaCategory)}>
            {MEDIA_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {MEDIA_CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="toolbar" style={{ marginTop: 16 }}>
        <SearchInput value={q} onChange={setQ} placeholder="Buscar por nome ou tag" />
        <select className="select" value={orient} onChange={(e) => setOrient(e.target.value as typeof orient)} aria-label="Orientação">
          <option value="all">Todas as orientações</option>
          <option value="retrato">Retrato</option>
          <option value="quadrado">Quadrado</option>
          <option value="paisagem">Paisagem</option>
        </select>
      </div>
      <div className="row wrap" style={{ marginBottom: 16, gap: 6 }}>
        <button className="chip" aria-pressed={cat === 'all'} onClick={() => setCat('all')}>
          Todas <span className="num">{data.marketing_media.length}</span>
        </button>
        {MEDIA_CATEGORIES.map((c) => (
          <button key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>
            {MEDIA_CATEGORY_LABEL[c]} <span className="num">{counts[c] || 0}</span>
          </button>
        ))}
      </div>
      {items.length === 0 ? (
        <div className="card">
          <Empty icon={<Images />} title="Nenhuma imagem" text={data.marketing_media.length ? 'Nada corresponde aos filtros.' : 'Envie imagens para usá-las em publicações e stories.'} />
        </div>
      ) : (
        <div className="media-grid">
          {items.map((m) => (
            <button key={m.id} className="media-card" onClick={() => setOpen(m)}>
              <Thumb path={m.path} ratio="1 / 1" />
              <div className="media-meta">
                <div className="truncate" style={{ fontSize: 12.5 }}>{m.name}</div>
                <div className="faint num" style={{ fontSize: 11.5 }}>
                  {MEDIA_CATEGORY_LABEL[m.category]} · {m.width}×{m.height}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
      {open && (
        <MediaDetail
          item={data.marketing_media.find((m) => m.id === open.id) || open}
          onClose={() => setOpen(null)}
          onUse={(m) => {
            setOpen(null);
            setUsePub(m);
          }}
        />
      )}
      {usePub && <PublicationForm preset={{ media_path: usePub.path, media_width: usePub.width, media_height: usePub.height }} onClose={() => setUsePub(null)} />}
    </>
  );
}

function MediaDetail({ item, onClose, onUse }: { item: MediaItem; onClose: () => void; onUse: (m: MediaItem) => void }) {
  const { data, update, remove } = useStore();
  const { url } = useFileUrl(item.path);
  const [name, setName] = useState(item.name);
  const [tags, setTags] = useState(item.tags);
  const [category, setCategory] = useState(item.category);
  const usedPubs = data.marketing_publications.filter((p) => p.media_path === item.path).length;
  const usedStories = data.marketing_stories.filter((s) => s.media_path === item.path).length;
  const usedAvatar = data.instagram_profiles.some((p) => p.avatar_path === item.path || p.preview_items?.some((i) => i.media_path === item.path));
  const inUse = usedPubs + usedStories > 0 || usedAvatar;
  const dirty = name !== item.name || tags !== item.tags || category !== item.category;

  return (
    <Modal
      title="Detalhes da mídia"
      size="wide"
      onClose={onClose}
      footer={
        <>
          <Button
            variant="danger"
            icon={<Trash2 />}
            onClick={async () => {
              if (inUse) return void toast.error('Esta imagem está em uso em publicações, stories ou no preview. Remova o uso antes de excluir.');
              if (await confirmDialog({ title: `Excluir “${item.name}”?`, text: 'O arquivo será removido permanentemente.' })) {
                if (await attempt(() => remove('marketing_media', item.id, { files: [item.path] }))) onClose();
              }
            }}
          >
            Excluir
          </Button>
          <span className="spacer" />
          {url && (
            <a className="btn" href={url} download={`${item.name}.${item.path.split('.').pop()}`}>
              <Download size={15} /> Baixar
            </a>
          )}
          <Button icon={<Plus />} onClick={() => onUse(item)}>
            Usar em publicação
          </Button>
          <Button variant="primary" disabled={!dirty} onClick={() => attempt(() => update('marketing_media', item.id, { name: name.trim(), tags: tags.trim(), category }))}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="pub-form" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 18 }}>
        <Thumb path={item.path} ratio={item.width && item.height ? `${item.width} / ${item.height}` : '1 / 1'} fit="contain" style={{ borderRadius: 8, maxHeight: 420, background: 'var(--bg)' }} />
        <div className="stack">
          <Field label="Nome">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          </Field>
          <Field label="Categoria">
            <select className="select" value={category} onChange={(e) => setCategory(e.target.value as MediaCategory)}>
              {MEDIA_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {MEDIA_CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tags" hint="Separe por vírgulas para facilitar a busca.">
            <input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="deck, promoção, verão" />
          </Field>
          <dl className="kv">
            <dt>Dimensões</dt>
            <dd className="num">
              {item.width}×{item.height}px {orientation(item.width, item.height) && <Badge plain>{orientation(item.width, item.height)}</Badge>}
            </dd>
            <dt>Tamanho</dt>
            <dd className="num">{fileSize(item.size)}</dd>
            <dt>Tipo</dt>
            <dd>{item.mime || '—'}</dd>
            <dt>Enviado em</dt>
            <dd>{fmtDate(item.created_at.slice(0, 10))}</dd>
            <dt>Em uso</dt>
            <dd>
              {usedPubs} publicações · {usedStories} stories{usedAvatar ? ' · perfil' : ''}
            </dd>
          </dl>
        </div>
      </div>
    </Modal>
  );
}
