import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { WORKSPACES } from '../nav';
import { fmtDate, matches, money } from '../lib/format';
import { navigate } from '../lib/router';
import { useRoute } from '../lib/route-context';
import { useStore } from '../lib/store';

interface Hit {
  id: string;
  group: string;
  label: string;
  sub?: string;
  go: () => void;
}

/** Global search scoped to the active workspace only. */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const { ws } = useRoute();
  const { data } = useStore();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const hits = useMemo<Hit[]>(() => {
    const out: Hit[] = [];
    const def = WORKSPACES[ws];
    for (const n of def.nav) if (matches(q, n.label)) out.push({ id: `nav:${n.id}`, group: 'Ir para', label: n.label, go: () => navigate(ws, n.id) });
    if (matches(q, 'Configurações')) out.push({ id: 'nav:cfg', group: 'Ir para', label: 'Configurações', go: () => navigate(ws, 'configuracoes') });
    if (!q.trim()) return out;
    const add = (group: string, page: string, id: string, label: string, sub: string | undefined, ...fields: (string | undefined | null)[]) => {
      if (matches(q, label, sub, ...fields)) out.push({ id: `${page}:${id}`, group, label, sub, go: () => navigate(ws, page, { open: id }) });
    };
    if (ws === 'madeireira') {
      data.marketing_publications.forEach((p) => add('Publicações', 'publicacoes', p.id, p.title, fmtDate(p.scheduled_at), p.caption, p.category));
      data.marketing_ideas.forEach((i) => add('Planejamento', 'planejamento', i.id, i.title, i.format, i.description));
      data.marketing_media.forEach((m) => add('Mídia', 'midia', m.id, m.name, m.category, m.tags));
      data.marketing_calendar.forEach((c) => add('Calendário', 'calendario', c.note_date, c.title, fmtDate(c.note_date), c.description));
    } else {
      data.customers.forEach((c) => add('Clientes', 'clientes', c.id, c.company, c.contact_name, c.email, c.phone, c.notes));
      data.sales.forEach((s) => add('Vendas', 'vendas', s.id, `${s.company} · ${s.product_name}`, `${money(s.amount)} · ${fmtDate(s.sale_date)}`, s.contact_name, s.notes));
      data.projects.forEach((p) => add('Projetos', 'projetos', p.id, p.name, p.website_type, p.notes));
      data.website_products.forEach((p) => add('Meus Sites', 'sites', p.id, p.name, p.category, p.description));
      data.pricing_entries.forEach((p) => add('Tabela de Preços', 'precos', p.id, p.service, p.category, p.description));
      data.expenses.forEach((e) => add('Despesas', 'financeiro', e.id, e.description, money(e.amount), e.category));
    }
    return out.slice(0, 60);
  }, [q, ws, data]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (h?: Hit) => {
    if (!h) return;
    onClose();
    h.go();
  };
  let lastGroup = '';
  return (
    <div className="overlay" style={{ placeItems: 'start center' }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-label="Busca global">
        <div className="palette-input">
          <Search size={16} className="muted" />
          <input
            autoFocus
            value={q}
            placeholder={`Buscar em ${WORKSPACES[ws].name}…`}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(hits.length - 1, a + 1));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              }
              if (e.key === 'Enter') choose(hits[active]);
            }}
          />
        </div>
        <div className="palette-list" ref={listRef}>
          {hits.length === 0 && <div className="empty" style={{ padding: 28 }}>Nenhum resultado para “{q}”.</div>}
          {hits.map((h, i) => {
            const header = h.group !== lastGroup ? h.group : null;
            lastGroup = h.group;
            return (
              <div key={h.id}>
                {header && <div className="palette-group">{header}</div>}
                <button className="palette-item" data-active={i === active} onMouseMove={() => setActive(i)} onClick={() => choose(h)}>
                  <ArrowRight />
                  <span className="truncate" style={{ flex: 1 }}>
                    {h.label}
                  </span>
                  {h.sub && (
                    <span className="faint truncate" style={{ fontSize: 12, maxWidth: 200 }}>
                      {h.sub}
                    </span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
