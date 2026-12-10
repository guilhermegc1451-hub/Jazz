import { useMemo, useRef, useState } from 'react';
import { Clock, Globe, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, confirmDialog, Empty, Field, FormModal, MoneyInput, PageHeader, SearchInput, Thumb } from '../../components/ui';
import { matches, money } from '../../lib/format';
import { useOpenParam } from '../../lib/hooks';
import { readImageMeta } from '../../lib/image';
import { attempt, useStore } from '../../lib/store';
import type { NewRow, WebsiteProduct } from '../../lib/types';
import { toast } from 'sonner';
import { SiteImportButton } from './SiteImport';

/** Names only — prices start empty and must be set by the user. */
const STARTER_NAMES: [string, string][] = [
  ['Landing Page', 'Landing Pages'],
  ['Website Institucional', 'Sites Institucionais'],
  ['E-commerce', 'Lojas Virtuais'],
  ['Website Personalizado', 'Sites Personalizados'],
];

export function Products() {
  const { data, create } = useStore();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('all');
  const [form, setForm] = useState<{ p?: WebsiteProduct } | null>(null);

  useOpenParam((id) => {
    const p = data.website_products.find((x) => x.id === id);
    if (p) setForm({ p });
  });

  const salesBy = useMemo(() => {
    const m = new Map<string, { count: number; total: number }>();
    data.sales.forEach((s) => {
      if (!s.product_id || s.status === 'cancelada' || s.status === 'negociacao') return;
      const x = m.get(s.product_id) || { count: 0, total: 0 };
      x.count++;
      x.total += s.amount;
      m.set(s.product_id, x);
    });
    return m;
  }, [data.sales]);
  const categories = [...new Set(data.website_products.map((p) => p.category).filter(Boolean))].sort();
  const items = data.website_products
    .filter((p) => (category === 'all' || p.category === category) && matches(q, p.name, p.description, p.category, p.features.join(' ')))
    .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));

  return (
    <>
      <PageHeader
        title="Meus Sites"
        subtitle="Catálogo dos sites e serviços que você cria e vende."
        actions={
          <>
            <SiteImportButton />
            <Button variant="primary" icon={<Plus />} onClick={() => setForm({})}>
              Novo site
            </Button>
          </>
        }
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar no catálogo" />
        <select className="select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Categoria">
          <option value="all">Todas as categorias</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      {data.website_products.length === 0 ? (
        <div className="card">
          <Empty
            icon={<Globe />}
            title="Seu catálogo está vazio"
            text="Cadastre os tipos de site que você vende. Você pode começar com os modelos básicos e definir seus próprios preços."
            action={
              <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
                <SiteImportButton variant="primary" />
                <Button
                  onClick={() =>
                    attempt(async () => {
                      for (const [name, cat] of STARTER_NAMES)
                        await create('website_products', { name, category: cat, description: '', price: 0, promo_price: null, delivery_days: null, cover_path: null, features: [], active: true }, { silent: true });
                      toast.success('Modelos criados — defina os preços de cada um');
                    })
                  }
                >
                  Criar modelos básicos
                </Button>
                <Button icon={<Plus />} onClick={() => setForm({})}>
                  Novo site
                </Button>
              </div>
            }
          />
        </div>
      ) : items.length === 0 ? (
        <div className="card">
          <Empty title="Nada encontrado" />
        </div>
      ) : (
        <div className="product-grid">
          {items.map((p) => {
            const s = salesBy.get(p.id);
            return (
              <article key={p.id} className="product-card" data-inactive={!p.active} onClick={() => setForm({ p })}>
                <Thumb path={p.cover_path} ratio="16 / 10" />
                <div className="stack" style={{ padding: 16, gap: 10, flex: 1 }}>
                  <div className="row" style={{ alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 15 }}>{p.name}</div>
                      <div className="faint" style={{ fontSize: 12 }}>{p.category || 'Sem categoria'}</div>
                    </div>
                    {!p.active && <Badge tone="muted">Inativo</Badge>}
                  </div>
                  <div className="row" style={{ alignItems: 'baseline', gap: 8 }}>
                    {p.price === 0 && p.promo_price == null ? (
                      <span style={{ color: 'var(--warn)', fontSize: 13 }}>Preço a definir</span>
                    ) : p.promo_price != null ? (
                      <>
                        <strong className="num" style={{ fontSize: 18 }}>{money(p.promo_price)}</strong>
                        <s className="faint num" style={{ fontSize: 13 }}>{money(p.price)}</s>
                      </>
                    ) : (
                      <strong className="num" style={{ fontSize: 18 }}>{money(p.price)}</strong>
                    )}
                  </div>
                  {p.description && <p className="muted" style={{ margin: 0, fontSize: 13, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.description}</p>}
                  {p.features.length > 0 && (
                    <ul className="features">
                      {p.features.slice(0, 4).map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                      {p.features.length > 4 && <li className="faint">+{p.features.length - 4} itens</li>}
                    </ul>
                  )}
                  <div className="row faint" style={{ fontSize: 12, marginTop: 'auto', paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                    {p.delivery_days != null && (
                      <span className="row" style={{ gap: 4 }}>
                        <Clock size={12} /> {p.delivery_days} dias
                      </span>
                    )}
                    <span className="spacer" />
                    <span className="num">
                      {s ? `${s.count} ${s.count === 1 ? 'venda' : 'vendas'} · ${money(s.total)}` : 'Nenhuma venda'}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {form && <ProductForm product={form.p} onClose={() => setForm(null)} />}
    </>
  );
}

function ProductForm({ product, onClose }: { product?: WebsiteProduct; onClose: () => void }) {
  const { data, create, update, remove, upload, backend } = useStore();
  const [d, setD] = useState<NewRow<WebsiteProduct>>(
    product
      ? { name: product.name, category: product.category, description: product.description, price: product.price, promo_price: product.promo_price, delivery_days: product.delivery_days, cover_path: product.cover_path, features: product.features, active: product.active }
      : { name: '', category: '', description: '', price: 0, promo_price: null, delivery_days: null, cover_path: null, features: [], active: true },
  );
  const [features, setFeatures] = useState(d.features.join('\n'));
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof NewRow<WebsiteProduct>>(k: K, v: NewRow<WebsiteProduct>[K]) => setD((x) => ({ ...x, [k]: v }));
  const categories = [...new Set(data.website_products.map((p) => p.category).filter(Boolean))];
  const salesCount = product ? data.sales.filter((s) => s.product_id === product.id).length : 0;

  return (
    <FormModal
      title={product ? 'Editar site' : 'Novo site'}
      size="wide"
      onClose={onClose}
      onSubmit={() =>
        attempt(async () => {
          const row = { ...d, name: d.name.trim(), category: d.category.trim(), features: features.split('\n').map((f) => f.trim()).filter(Boolean) };
          if (product) {
            await update('website_products', product.id, row);
            if (product.cover_path && product.cover_path !== row.cover_path) backend.removeFile(product.cover_path).catch(() => undefined);
          } else await create('website_products', row);
        })
      }
      extraFooter={
        product && (
          <Button
            variant="danger"
            icon={<Trash2 />}
            onClick={async () => {
              if (!(await confirmDialog({ title: `Excluir “${product.name}”?`, text: salesCount ? `As ${salesCount} vendas registradas mantêm o nome e o valor histórico.` : undefined }))) return;
              const ok = await attempt(async () => {
                for (const s of data.sales.filter((x) => x.product_id === product.id)) await update('sales', s.id, { product_id: null }, { silent: true });
                await remove('website_products', product.id, { files: [product.cover_path] });
              });
              if (ok) onClose();
            }}
          >
            Excluir
          </Button>
        )
      }
    >
      <div className="pub-form" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 240px) minmax(0, 1fr)', gap: 18 }}>
        <div className="stack" style={{ gap: 8 }}>
          <button type="button" onClick={() => fileRef.current?.click()} style={{ padding: 0, border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', cursor: 'pointer', background: 'none' }}>
            <Thumb path={d.cover_path} ratio="16 / 10" />
          </button>
          <div className="row">
            <Button size="sm" icon={<ImagePlus />} loading={uploading} onClick={() => fileRef.current?.click()}>
              {d.cover_path ? 'Trocar capa' : 'Adicionar capa'}
            </Button>
            {d.cover_path && (
              <Button size="sm" variant="ghost" onClick={() => set('cover_path', null)}>
                Remover
              </Button>
            )}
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
              await attempt(async () => set('cover_path', await upload(f)));
              setUploading(false);
            }}
          />
          <label className="row" style={{ fontSize: 13, color: 'var(--text-2)', cursor: 'pointer', marginTop: 6 }}>
            <input type="checkbox" checked={d.active} onChange={(e) => set('active', e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
            Disponível para venda
          </label>
        </div>
        <div className="stack">
          <div className="grid-2">
            <Field label="Nome">
              <input className="input" autoFocus value={d.name} onChange={(e) => set('name', e.target.value)} maxLength={100} />
            </Field>
            <Field label="Categoria">
              <input className="input" list="product-cats" value={d.category} onChange={(e) => set('category', e.target.value)} maxLength={60} />
              <datalist id="product-cats">
                {[...new Set([...categories, 'Landing Pages', 'Sites Institucionais', 'Lojas Virtuais', 'Sites Personalizados'])].map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Preço padrão">
              <MoneyInput value={d.price} onChange={(v) => set('price', v ?? 0)} />
            </Field>
            <Field label="Preço promocional" hint="Deixe vazio se não houver promoção.">
              <MoneyInput allowEmpty value={d.promo_price} onChange={(v) => set('promo_price', v)} />
            </Field>
            <Field label="Prazo estimado (dias)">
              <input className="input num" type="number" min={0} max={365} value={d.delivery_days ?? ''} onChange={(e) => set('delivery_days', e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))))} />
            </Field>
          </div>
          <Field label="Descrição">
            <textarea className="textarea" value={d.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
          <Field label="O que está incluído" hint="Um item por linha.">
            <textarea className="textarea" rows={4} value={features} onChange={(e) => setFeatures(e.target.value)} placeholder={'Domínio e hospedagem\nFormulário de contato\nSEO básico'} />
          </Field>
          {product && salesCount > 0 && <p className="faint" style={{ margin: 0, fontSize: 12 }}>Alterar o preço não afeta as {salesCount} vendas já registradas.</p>}
        </div>
      </div>
    </FormModal>
  );
}

