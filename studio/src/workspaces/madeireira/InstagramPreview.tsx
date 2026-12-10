import { useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Camera, ClipboardPaste, Grid3x3, ImagePlus, Link2, Pencil, Plus, Trash2, UserSquare2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Field, FormModal, Modal, PageHeader, Segmented, Thumb, useFileUrl } from '../../components/ui';
import { fmtDateTime } from '../../lib/format';
import { usePrefs, useMediaQuery } from '../../lib/hooks';
import { orientation, readImageMeta } from '../../lib/image';
import { attempt, useStore } from '../../lib/store';
import type { InstagramProfile, NewRow, PreviewItem, Publication } from '../../lib/types';
import { PublicationForm, useMediaUpload } from './shared';
import { canReadClipboard, useImageIntake } from '../../components/Dropzone';
import { readTransfer } from '../../lib/image-intake';

type GridItem =
  | { kind: 'pub'; id: string; media_path: string | null; w: number | null; h: number | null; planned: boolean; pub: Publication }
  | { kind: 'preview'; id: string; media_path: string; w: number | null; h: number | null; planned: true; item: PreviewItem };

const DEFAULT_PROFILE: NewRow<InstagramProfile> = {
  username: 'madeireiraideal',
  display_name: 'Madeireira Ideal',
  category_label: '',
  bio: '',
  link: '',
  avatar_path: null,
  followers_label: '',
  following_label: '',
  planned_order: [],
  preview_items: [],
};

export function InstagramPreview() {
  const { data, create, update } = useStore();
  const prefs = usePrefs();
  const wide = useMediaQuery('(min-width: 1180px)');
  const [view, setView] = useState<'atual' | 'planejado' | 'comparar'>('planejado');
  const [highlight, setHighlight] = useState(true);
  const [editProfile, setEditProfile] = useState(false);
  const [open, setOpen] = useState<GridItem | null>(null);
  const [editingPub, setEditingPub] = useState<Publication | null>(null);
  const [newFrom, setNewFrom] = useState<PreviewItem | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadMedia = useMediaUpload();

  const stored = data.instagram_profiles[0];
  const profile: NewRow<InstagramProfile> = { ...DEFAULT_PROFILE, ...stored, preview_items: stored?.preview_items || [], planned_order: stored?.planned_order || [] };

  const saveProfile = async (patch: Partial<NewRow<InstagramProfile>>, silent = true) => {
    if (stored) await update('instagram_profiles', stored.id, patch, { silent });
    else await create('instagram_profiles', { ...DEFAULT_PROFILE, ...patch }, { silent });
  };

  const published = useMemo<GridItem[]>(
    () =>
      data.marketing_publications
        .filter((p) => p.status === 'publicado')
        .sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at))
        .map((p) => ({ kind: 'pub', id: p.id, media_path: p.media_path, w: p.media_width, h: p.media_height, planned: false, pub: p })),
    [data.marketing_publications],
  );

  const plannedList = useMemo<GridItem[]>(() => {
    const pubs: GridItem[] = data.marketing_publications
      .filter((p) => p.status === 'planejado')
      .map((p) => ({ kind: 'pub', id: p.id, media_path: p.media_path, w: p.media_width, h: p.media_height, planned: true, pub: p }));
    const prev: GridItem[] = profile.preview_items.map((i) => ({ kind: 'preview', id: i.id, media_path: i.media_path, w: i.media_width, h: i.media_height, planned: true, item: i }));
    const all = new Map([...pubs, ...prev].map((g) => [g.id, g]));
    const ordered = profile.planned_order.map((id) => all.get(id)).filter(Boolean) as GridItem[];
    const rest = [...all.values()]
      .filter((g) => !profile.planned_order.includes(g.id))
      .sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
    // Items never ordered go on top (most recent first), like a new post would.
    return [...rest, ...ordered];
  }, [data.marketing_publications, profile.preview_items, profile.planned_order]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= plannedList.length || from === to) return;
    const ids = plannedList.map((g) => g.id);
    const [x] = ids.splice(from, 1);
    ids.splice(to, 0, x);
    saveProfile({ planned_order: ids }).catch(() => undefined);
  };

  const addPreviewImages = async (files: File[]) => {
    setBusy(true);
    const media = await uploadMedia(files, 'posts');
    if (media.length) {
      const items: PreviewItem[] = await Promise.all(
        media.map(async (m) => ({ id: crypto.randomUUID(), media_path: m.path, media_width: m.width, media_height: m.height, added_at: new Date().toISOString() })),
      );
      await attempt(() => saveProfile({ preview_items: [...items, ...profile.preview_items], planned_order: [...items.map((i) => i.id), ...plannedList.map((g) => g.id)] }));
      toast.success(`${items.length} ${items.length === 1 ? 'imagem adicionada' : 'imagens adicionadas'} ao preview`);
      setView((v) => (v === 'atual' ? 'planejado' : v));
    }
    setBusy(false);
  };

  const removePreview = (id: string) =>
    saveProfile({ preview_items: profile.preview_items.filter((i) => i.id !== id), planned_order: profile.planned_order.filter((x) => x !== id) }).then(() => toast.success('Removida do preview'));

  const intake = useImageIntake({ onFiles: addPreviewImages, multiple: true, crop: true });
  const plannedGrid = [...plannedList, ...published];
  const phones = view === 'comparar' ? (['atual', 'planejado'] as const) : ([view] as const);

  return (
    <>
      <PageHeader
        title="Instagram Preview"
        subtitle="Simule o perfil antes de publicar. O preview nunca altera publicações já registradas."
        actions={
          <>
            <Button icon={<UserSquare2 />} onClick={() => setEditProfile(true)}>
              Editar perfil
            </Button>
            {canReadClipboard() && (
              <Button icon={<ClipboardPaste />} onClick={intake.pasteFromClipboard}>
                Colar imagem
              </Button>
            )}
            <Button variant="primary" icon={<ImagePlus />} loading={busy || intake.busy} onClick={() => fileRef.current?.click()}>
              Adicionar imagens
            </Button>
            <input
              ref={(el) => {
                fileRef.current = el;
                intake.pasteRef.current = el;
              }}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const f = [...(e.target.files || [])];
                e.target.value = '';
                if (f.length) intake.accept(f, []);
              }}
            />
            {intake.cropUI}
          </>
        }
      />
      <div className="toolbar">
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'atual', label: `Perfil Atual · ${published.length}` },
            { value: 'planejado', label: `Perfil Planejado · ${plannedGrid.length}` },
            ...(wide ? [{ value: 'comparar' as const, label: 'Comparar' }] : []),
          ]}
        />
        {view !== 'atual' && (
          <Segmented value={highlight ? 'on' : 'off'} onChange={(v) => setHighlight(v === 'on')} options={[{ value: 'on', label: 'Destacar planejados' }, { value: 'off', label: 'Visual final' }]} />
        )}
        <span className="faint" style={{ fontSize: 12 }}>
          Grade {prefs.gridRatio} · altere em Configurações
        </span>
      </div>

      <div className="ig-layout">
        <div className="ig-phones" data-count={phones.length}>
          {phones.map((v) => (
            <div key={v} className="stack" style={{ gap: 8, alignItems: 'center' }}>
              {phones.length > 1 && <span className="muted" style={{ fontSize: 12 }}>{v === 'atual' ? 'Perfil Atual' : 'Perfil Planejado'}</span>}
              <PhoneProfile
                profile={profile}
                items={v === 'atual' ? published : plannedGrid}
                ratio={prefs.gridRatio}
                highlight={v === 'planejado' && highlight}
                onOpen={setOpen}
                draggable={v === 'planejado'}
                plannedCount={plannedList.length}
                onMove={move}
                onDropTransfer={(dt) => {
                  const { files, urls } = readTransfer(dt);
                  intake.accept(files, urls);
                }}
              />
            </div>
          ))}
        </div>

        <aside className="stack" style={{ gap: 12, minWidth: 0 }}>
          <div className="card stack" style={{ gap: 10 }}>
            <h2 className="section-title">Ordem planejada</h2>
            <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
              Arraste na grade ou use as setas. O primeiro item aparece no topo do perfil. A ordem é só do preview.
            </p>
            {plannedList.length === 0 ? (
              <div className="faint" style={{ fontSize: 13, padding: '8px 0' }}>
                Nenhum item planejado. Adicione imagens ou crie publicações com status “Planejado”.
              </div>
            ) : (
              <div className="list">
                {plannedList.map((g, i) => {
                  const o = orientation(g.w, g.h);
                  return (
                    <div key={g.id} className="list-row" style={{ gap: 10 }}>
                      <span className="faint num" style={{ width: 18, fontSize: 12 }}>
                        {i + 1}
                      </span>
                      <Thumb path={g.media_path} ratio={prefs.gridRatio === '1:1' ? '1 / 1' : '3 / 4'} style={{ width: 34, borderRadius: 4, flexShrink: 0 }} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="truncate" style={{ fontSize: 13 }}>
                          {g.kind === 'pub' ? g.pub.title : 'Imagem de simulação'}
                        </div>
                        <div className="meta">
                          {g.kind === 'pub' ? fmtDateTime(g.pub.scheduled_at) : 'Somente preview'}
                          {o === 'paisagem' && ' · será recortada'}
                        </div>
                      </div>
                      <Button size="sm" variant="ghost" iconOnly icon={<ArrowUp />} aria-label="Mover para cima" disabled={i === 0} onClick={() => move(i, i - 1)} />
                      <Button size="sm" variant="ghost" iconOnly icon={<ArrowDown />} aria-label="Mover para baixo" disabled={i === plannedList.length - 1} onClick={() => move(i, i + 1)} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="card stack" style={{ gap: 8 }}>
            <h2 className="section-title">Resumo</h2>
            <dl className="kv" style={{ gridTemplateColumns: '1fr auto' }}>
              <dt>Publicados</dt>
              <dd className="num">{published.length}</dd>
              <dt>Publicações planejadas</dt>
              <dd className="num">{plannedList.filter((g) => g.kind === 'pub').length}</dd>
              <dt>Imagens de simulação</dt>
              <dd className="num">{profile.preview_items.length}</dd>
              <dt>Sem imagem</dt>
              <dd className="num">{plannedGrid.filter((g) => !g.media_path).length}</dd>
            </dl>
          </div>
        </aside>
      </div>

      {editProfile && <ProfileForm profile={profile} onSave={(p) => saveProfile(p, false)} onClose={() => setEditProfile(false)} />}
      {open && (
        <PostView
          item={open}
          profile={profile}
          onClose={() => setOpen(null)}
          onEdit={() => {
            if (open.kind === 'pub') setEditingPub(open.pub);
            setOpen(null);
          }}
          onCreatePublication={() => {
            if (open.kind === 'preview') setNewFrom(open.item);
            setOpen(null);
          }}
          onRemovePreview={() => {
            if (open.kind === 'preview') removePreview(open.id).catch(() => undefined);
            setOpen(null);
          }}
        />
      )}
      {editingPub && <PublicationForm publication={editingPub} onClose={() => setEditingPub(null)} />}
      {newFrom && (
        <PublicationForm
          preset={{ media_path: newFrom.media_path, media_width: newFrom.media_width, media_height: newFrom.media_height, status: 'planejado' }}
          onClose={() => {
            setNewFrom(null);
          }}
        />
      )}
    </>
  );
}

function sortKey(g: GridItem) {
  return g.kind === 'pub' ? g.pub.scheduled_at : g.item.added_at.slice(0, 16);
}

function Avatar({ path, size }: { path: string | null; size: number }) {
  const { url } = useFileUrl(path);
  return (
    <div className="ig-avatar" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" /> : <Camera size={size * 0.3} />}
    </div>
  );
}

function PhoneProfile({
  profile,
  items,
  ratio,
  highlight,
  onOpen,
  draggable,
  plannedCount,
  onMove,
  onDropTransfer,
}: {
  profile: NewRow<InstagramProfile>;
  items: GridItem[];
  ratio: '3:4' | '1:1';
  highlight: boolean;
  onOpen: (g: GridItem) => void;
  draggable: boolean;
  plannedCount: number;
  onMove: (from: number, to: number) => void;
  onDropTransfer: (dt: DataTransfer) => void;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  return (
    <div
      className="ig-phone"
      onDragOver={(e) => (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('text/uri-list')) && e.preventDefault()}
      onDrop={(e) => {
        const t = e.dataTransfer.types;
        if (t.includes('Files') || t.includes('text/uri-list')) {
          e.preventDefault();
          onDropTransfer(e.dataTransfer);
        }
      }}
    >
      <div className="ig-top">
        <strong>{profile.username || 'usuario'}</strong>
      </div>
      <div className="ig-head">
        <Avatar path={profile.avatar_path} size={78} />
        <div className="ig-counts">
          <div>
            <strong className="num">{items.length}</strong>
            <span>posts</span>
          </div>
          <div>
            <strong className="num">{profile.followers_label || '—'}</strong>
            <span>seguidores</span>
          </div>
          <div>
            <strong className="num">{profile.following_label || '—'}</strong>
            <span>seguindo</span>
          </div>
        </div>
      </div>
      <div className="ig-bio">
        <strong>{profile.display_name}</strong>
        {profile.category_label && <div className="ig-cat">{profile.category_label}</div>}
        {profile.bio && <div style={{ whiteSpace: 'pre-line' }}>{profile.bio}</div>}
        {profile.link && (
          <div className="ig-link">
            <Link2 size={12} /> {profile.link.replace(/^https?:\/\//, '')}
          </div>
        )}
      </div>
      <div className="ig-fake-buttons" aria-hidden>
        <span>Seguir</span>
        <span>Mensagem</span>
      </div>
      <div className="ig-tabs" aria-hidden>
        <Grid3x3 size={18} />
      </div>
      {items.length === 0 ? (
        <div className="empty" style={{ padding: 36 }}>
          <Camera />
          <strong>Nenhuma publicação</strong>
        </div>
      ) : (
        <div className="ig-grid">
          {items.map((g, i) => {
            const canDrag = draggable && i < plannedCount;
            return (
              <button
                key={g.id}
                className="ig-cell"
                data-planned={highlight && g.planned}
                data-over={over === i && drag !== null && drag !== i}
                style={{ aspectRatio: ratio === '1:1' ? '1 / 1' : '3 / 4', opacity: drag === i ? 0.4 : 1 }}
                draggable={canDrag}
                onDragStart={(e) => {
                  setDrag(i);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', g.id);
                }}
                onDragEnd={() => {
                  setDrag(null);
                  setOver(null);
                }}
                onDragOver={(e) => {
                  if (drag !== null && i < plannedCount) {
                    e.preventDefault();
                    setOver(i);
                  }
                }}
                onDrop={(e) => {
                  if (drag !== null && i < plannedCount) {
                    e.preventDefault();
                    e.stopPropagation();
                    onMove(drag, i);
                  }
                  setDrag(null);
                  setOver(null);
                }}
                onClick={() => onOpen(g)}
                aria-label={g.kind === 'pub' ? g.pub.title : 'Imagem de simulação'}
              >
                <Thumb path={g.media_path} ratio="auto" style={{ position: 'absolute', inset: 0 }} />
                {highlight && g.planned && <span className="ig-flag">{g.kind === 'preview' ? 'Simulação' : 'Planejado'}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ProfileForm({ profile, onSave, onClose }: { profile: NewRow<InstagramProfile>; onSave: (p: Partial<NewRow<InstagramProfile>>) => Promise<void>; onClose: () => void }) {
  const { upload } = useStore();
  const [p, setP] = useState(profile);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof NewRow<InstagramProfile>, v: string) => setP((x) => ({ ...x, [k]: v }));
  return (
    <FormModal
      title="Perfil do Instagram"
      onClose={onClose}
      onSubmit={() =>
        attempt(() =>
          onSave({
            username: p.username.trim().replace(/^@/, ''),
            display_name: p.display_name.trim(),
            category_label: p.category_label.trim(),
            bio: p.bio,
            link: p.link.trim(),
            avatar_path: p.avatar_path,
            followers_label: p.followers_label.trim(),
            following_label: p.following_label.trim(),
          }),
        )
      }
    >
      <div className="row" style={{ gap: 14 }}>
        <Avatar path={p.avatar_path} size={64} />
        <div className="stack" style={{ gap: 6 }}>
          <Button size="sm" icon={<Pencil />} loading={uploading} onClick={() => fileRef.current?.click()}>
            Alterar foto
          </Button>
          <span className="faint" style={{ fontSize: 12 }}>
            Use a foto atual do perfil da Madeireira.
          </span>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            if (!(await readImageMeta(f))) return void toast.error('Imagem inválida.');
            setUploading(true);
            await attempt(async () => {
              const path = await upload(f);
              setP((x) => ({ ...x, avatar_path: path }));
            });
            setUploading(false);
          }}
        />
      </div>
      <div className="grid-2">
        <Field label="Nome de usuário">
          <input className="input" value={p.username} onChange={(e) => set('username', e.target.value)} maxLength={31} />
        </Field>
        <Field label="Nome exibido">
          <input className="input" value={p.display_name} onChange={(e) => set('display_name', e.target.value)} maxLength={64} />
        </Field>
        <Field label="Categoria" hint="Ex.: Loja de materiais de construção">
          <input className="input" value={p.category_label} onChange={(e) => set('category_label', e.target.value)} maxLength={60} />
        </Field>
        <Field label="Link">
          <input className="input" value={p.link} onChange={(e) => set('link', e.target.value)} placeholder="https://" />
        </Field>
        <Field label="Seguidores" hint="Copie do perfil real. Não é calculado.">
          <input className="input" value={p.followers_label} onChange={(e) => set('followers_label', e.target.value)} maxLength={12} />
        </Field>
        <Field label="Seguindo">
          <input className="input" value={p.following_label} onChange={(e) => set('following_label', e.target.value)} maxLength={12} />
        </Field>
      </div>
      <Field label={`Biografia · ${p.bio.length}/150`}>
        <textarea className="textarea" value={p.bio} maxLength={150} onChange={(e) => set('bio', e.target.value)} />
      </Field>
    </FormModal>
  );
}

function PostView({ item, profile, onClose, onEdit, onCreatePublication, onRemovePreview }: { item: GridItem; profile: NewRow<InstagramProfile>; onClose: () => void; onEdit: () => void; onCreatePublication: () => void; onRemovePreview: () => void }) {
  const ratio = item.w && item.h ? Math.min(Math.max(item.w / item.h, 0.8), 1.91) : 0.8;
  return (
    <Modal
      title={item.kind === 'pub' ? item.pub.title : 'Imagem de simulação'}
      onClose={onClose}
      footer={
        item.kind === 'pub' ? (
          <Button variant="primary" icon={<Pencil />} onClick={onEdit}>
            Editar publicação
          </Button>
        ) : (
          <>
            <Button variant="danger" icon={<Trash2 />} onClick={onRemovePreview}>
              Remover do preview
            </Button>
            <Button variant="primary" icon={<Plus />} onClick={onCreatePublication}>
              Criar publicação
            </Button>
          </>
        )
      }
    >
      <div className="row" style={{ gap: 10 }}>
        <Avatar path={profile.avatar_path} size={30} />
        <strong style={{ fontSize: 13 }}>{profile.username}</strong>
        <span className="spacer" />
        {item.kind === 'pub' ? <Badge tone={item.planned ? 'accent' : 'good'}>{item.planned ? 'Planejado' : 'Publicado'}</Badge> : <Badge>Somente preview</Badge>}
      </div>
      <Thumb path={item.media_path} ratio={String(ratio)} style={{ borderRadius: 6 }} />
      <div className="faint" style={{ fontSize: 12 }}>
        Feed: proporção {ratio === 0.8 ? '4:5' : ratio.toFixed(2)} (Instagram aceita de 4:5 a 1.91:1). {item.w && item.h ? `Original ${item.w}×${item.h}px.` : ''}
      </div>
      {item.kind === 'pub' && (
        <>
          <div style={{ fontSize: 13.5, whiteSpace: 'pre-line' }}>
            <strong>{profile.username}</strong> {item.pub.caption || <span className="faint">Sem legenda</span>}
          </div>
          <div className="faint" style={{ fontSize: 12 }}>
            {fmtDateTime(item.pub.scheduled_at)}
          </div>
        </>
      )}
    </Modal>
  );
}
