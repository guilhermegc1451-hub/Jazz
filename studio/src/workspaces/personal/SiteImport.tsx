import { useMemo, useRef, useState } from 'react';
import { FileUp, Globe, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Modal } from '../../components/ui';
import { useStore } from '../../lib/store';
import { extFor, imageBlob, parseSite, slug, type SiteContent } from '../../lib/site-import';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** When the studio is published next to the site (…/app/), the site is one folder up. */
function guessSiteUrl() {
  if (!/^https?:$/.test(location.protocol)) return '';
  return /\/app\/(index\.html)?$/.test(location.pathname) ? new URL('../', location.href).href : '';
}

export function SiteImportButton({ variant = 'default' }: { variant?: 'default' | 'primary' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} icon={<Globe />} onClick={() => setOpen(true)}>
        Importar do meu site
      </Button>
      {open && <SiteImport onClose={() => setOpen(false)} />}
    </>
  );
}

function SiteImport({ onClose }: { onClose: () => void }) {
  const { data, create, upload } = useStore();
  const [site, setSite] = useState<SiteContent | null>(null);
  const [url, setUrl] = useState(guessSiteUrl);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [toProducts, setToProducts] = useState(true);
  const [toPricing, setToPricing] = useState(true);
  const [skipSvc, setSkipSvc] = useState<Set<number>>(new Set());
  const [skipPj, setSkipPj] = useState<Set<number>>(new Set());

  const products = useMemo(() => new Set(data.website_products.map((p) => norm(p.name))), [data.website_products]);
  const prices = useMemo(() => new Set(data.pricing_entries.map((p) => norm(p.service))), [data.pricing_entries]);

  const load = (html: string, base: string | null) => {
    const s = parseSite(html, base);
    if (!s.services.length && !s.projects.length) {
      toast.error('Não encontrei serviços nem projetos nesse arquivo. Confira se é o index.html do site da Jazzbit.');
      return;
    }
    setSkipSvc(new Set());
    setSkipPj(new Set());
    setSite(s);
  };

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 40 * 1024 * 1024) return toast.error('Arquivo grande demais (máx. 40 MB).');
    setReading(true);
    try {
      load(await f.text(), null);
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const readUrl = async () => {
    let target: URL;
    try {
      target = new URL(url.trim().match(/^https?:\/\//) ? url.trim() : `https://${url.trim()}`);
    } catch {
      return toast.error('Endereço inválido.');
    }
    setReading(true);
    try {
      const res = await fetch(target.href, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      load(await res.text(), res.url || target.href);
    } catch {
      toast.error('O navegador não deixou ler esse endereço daqui. Use “Escolher arquivo” com o index.html do site.');
    } finally {
      setReading(false);
    }
  };

  const svcState = (name: string) => {
    const inProducts = products.has(norm(name));
    const inPricing = prices.has(norm(name));
    const pending = (toProducts && !inProducts) || (toPricing && !inPricing);
    return { inProducts, inPricing, pending };
  };

  const chosenSvc = site ? site.services.filter((s, i) => !skipSvc.has(i) && svcState(s.name).pending) : [];
  const chosenPj = site ? site.projects.filter((p, i) => !skipPj.has(i) && !products.has(norm(p.name))) : [];
  const total = chosenSvc.length + chosenPj.length;

  const run = async () => {
    if (!site || !total) return;
    setSaving(true);
    let ok = 0;
    let failed = 0;
    let noImage = 0;
    for (const s of chosenSvc) {
      const st = svcState(s.name);
      try {
        if (toProducts && !st.inProducts)
          await create('website_products', { name: s.name, category: s.category, description: s.description, price: 0, promo_price: null, delivery_days: null, cover_path: null, features: [], active: true }, { silent: true });
        if (toPricing && !st.inPricing)
          await create('pricing_entries', { category: s.category, service: s.name, description: s.description, price: 0, promo_price: null, maintenance_fee: null, extras: [] }, { silent: true });
        ok++;
      } catch {
        failed++;
      }
    }
    for (const p of chosenPj) {
      let cover: string | null = null;
      if (p.image) {
        try {
          const blob = await imageBlob(p.image);
          cover = await upload(blob, `${slug(p.name)}.${extFor(blob.type)}`);
        } catch {
          noImage++;
        }
      }
      try {
        await create('website_products', { name: p.name, category: p.tag || 'Projeto conceitual', description: p.description, price: 0, promo_price: null, delivery_days: null, cover_path: cover, features: p.segment ? [p.segment] : [], active: true }, { silent: true });
        ok++;
      } catch {
        failed++;
      }
    }
    setSaving(false);
    if (ok) toast.success(ok === 1 ? '1 item importado do site' : `${ok} itens importados do site`, { description: 'Os preços ficaram “a definir” — o site não mostra valores.' });
    if (failed) toast.error(failed === 1 ? '1 item não foi importado' : `${failed} itens não foram importados`);
    if (noImage) toast.warning(noImage === 1 ? '1 imagem não pôde ser copiada' : `${noImage} imagens não puderam ser copiadas`);
    if (!failed) onClose();
  };

  const toggle = (set: Set<number>, i: number, upd: (s: Set<number>) => void) => {
    const n = new Set(set);
    if (n.has(i)) n.delete(i);
    else n.add(i);
    upd(n);
  };

  return (
    <Modal
      title="Importar do meu site"
      size="wide"
      onClose={saving ? () => undefined : onClose}
      footer={
        site ? (
          <>
            <Button onClick={() => setSite(null)} disabled={saving}>
              Trocar arquivo
            </Button>
            <span className="spacer" />
            <Button variant="primary" loading={saving} disabled={!total} onClick={run} data-testid="site-import-run">
              {total ? `Importar ${total} ${total === 1 ? 'item' : 'itens'}` : 'Nada novo para importar'}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Cancelar</Button>
        )
      }
    >
      {!site ? (
        <div className="stack" style={{ gap: 18 }}>
          <p className="muted" style={{ margin: 0 }}>
            Leio o site da Jazzbit e trago os <b>serviços</b> para Meus Sites e para a Tabela de Preços, e os <b>projetos do portfólio</b> com as imagens. Você revisa tudo antes de salvar.
          </p>
          <div className="import-source">
            <FileUp />
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>Arquivo do site</strong>
              <div className="muted" style={{ fontSize: 12.5 }}>O index.html da Jazzbit (funciona sempre, até sem internet).</div>
            </div>
            <input ref={fileRef} type="file" accept=".html,.htm,text/html" hidden onChange={(e) => readFile(e.target.files?.[0])} data-testid="site-import-file" />
            <Button variant="primary" loading={reading} onClick={() => fileRef.current?.click()}>
              Escolher arquivo
            </Button>
          </div>
          <form
            className="import-source"
            onSubmit={(e) => {
              e.preventDefault();
              if (url.trim()) readUrl();
            }}
          >
            <Link2 />
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>Endereço do site</strong>
              <input className="input" style={{ marginTop: 6 }} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://seusite.com.br" inputMode="url" aria-label="Endereço do site" />
            </div>
            <Button type="submit" loading={reading} disabled={!url.trim()}>
              Ler site
            </Button>
          </form>
        </div>
      ) : (
        <div className="stack" style={{ gap: 18 }}>
          <div className="muted" style={{ fontSize: 13 }}>
            {site.title || 'Site lido'} · {site.services.length} serviços · {site.projects.length} projetos
            {site.whatsapp && <> · WhatsApp {site.whatsapp}</>}
          </div>

          {site.services.length > 0 && (
            <section className="stack" style={{ gap: 8 }}>
              <div className="row" style={{ flexWrap: 'wrap', gap: 14 }}>
                <strong style={{ flex: 1 }}>Serviços</strong>
                <label className="row" style={{ gap: 6, fontSize: 13 }}>
                  <input type="checkbox" checked={toProducts} onChange={(e) => setToProducts(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
                  em Meus Sites
                </label>
                <label className="row" style={{ gap: 6, fontSize: 13 }}>
                  <input type="checkbox" checked={toPricing} onChange={(e) => setToPricing(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
                  na Tabela de Preços
                </label>
              </div>
              {site.services.map((s, i) => {
                const st = svcState(s.name);
                return (
                  <label key={i} className="import-row" data-off={!st.pending || skipSvc.has(i)}>
                    <input type="checkbox" disabled={!st.pending} checked={st.pending && !skipSvc.has(i)} onChange={() => toggle(skipSvc, i, setSkipSvc)} style={{ accentColor: 'var(--accent)' }} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <b>{s.name}</b>
                        <Badge tone="muted">{s.category}</Badge>
                        {s.isNew && <Badge tone="accent">Novo no site</Badge>}
                        {!st.pending && <Badge tone="good">Já cadastrado</Badge>}
                      </span>
                      <span className="muted" style={{ fontSize: 12.5, display: 'block' }}>
                        {s.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </section>
          )}

          {site.projects.length > 0 && (
            <section className="stack" style={{ gap: 8 }}>
              <strong>Projetos do portfólio → Meus Sites</strong>
              {site.projects.map((p, i) => {
                const exists = products.has(norm(p.name));
                return (
                  <label key={i} className="import-row" data-off={exists || skipPj.has(i)}>
                    <input type="checkbox" disabled={exists} checked={!exists && !skipPj.has(i)} onChange={() => toggle(skipPj, i, setSkipPj)} style={{ accentColor: 'var(--accent)' }} />
                    {p.image ? <img className="import-thumb" src={p.image} alt="" /> : <span className="import-thumb" />}
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <b>{p.name}</b>
                        {p.segment && <span className="faint" style={{ fontSize: 12 }}>{p.segment}</span>}
                        {p.tag && <Badge tone="muted">{p.tag}</Badge>}
                        {exists && <Badge tone="good">Já cadastrado</Badge>}
                      </span>
                      <span className="muted" style={{ fontSize: 12.5, display: 'block' }}>
                        {p.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </section>
          )}

          <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>
            Preços entram como “a definir”{site.note ? ` — no site: “${site.note}”` : ''}. Itens já cadastrados não são duplicados.
          </p>
        </div>
      )}
    </Modal>
  );
}
