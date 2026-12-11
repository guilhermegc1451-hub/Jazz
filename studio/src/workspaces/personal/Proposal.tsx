import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, MessageCircle, RotateCcw, Save, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button, copyText, Modal, MoneyInput } from '../../components/ui';
import { money } from '../../lib/format';
import { useStore } from '../../lib/store';
import type { PricingEntry } from '../../lib/types';
import { DEFAULT_TEMPLATES, loadPrefs, PLACEHOLDERS, render, savePrefs, STAGES, suggestPrices, toTemplate, whatsappLink, type StageId } from '../../lib/proposal';

const priced = (e: PricingEntry) => e.price > 0;

/** Opens "Proposta em 3 etapas" for one service (or lets the user pick it). */
export function ProposalButton({ entry, compact }: { entry?: PricingEntry; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {compact ? (
        <Button size="sm" variant="ghost" iconOnly icon={<Send />} aria-label="Montar proposta" title="Proposta em 3 etapas" onClick={() => setOpen(true)} data-testid="proposal-row" />
      ) : (
        <Button icon={<Send />} onClick={() => setOpen(true)} data-testid="proposal-open">
          Proposta para cliente
        </Button>
      )}
      {open && <ProposalModal initial={entry} onClose={() => setOpen(false)} />}
    </>
  );
}

function ProposalModal({ initial, onClose }: { initial?: PricingEntry; onClose: () => void }) {
  const { data } = useStore();
  const entries = useMemo(() => data.pricing_entries.filter(priced).sort((a, b) => a.category.localeCompare(b.category) || a.service.localeCompare(b.service)), [data.pricing_entries]);
  const [prefs, setPrefs] = useState(loadPrefs);
  const [entryId, setEntryId] = useState(initial && priced(initial) ? initial.id : entries[0]?.id);
  const entry = entries.find((e) => e.id === entryId);
  const [client, setClient] = useState('');
  const customer = data.customers.find((c) => c.company.toLowerCase() === client.trim().toLowerCase() || (c.contact_name && c.contact_name.toLowerCase() === client.trim().toLowerCase()));

  if (!entry) {
    return (
      <Modal title="Proposta em 3 etapas" onClose={onClose}>
        <div className="empty">
          <strong>Nenhum serviço com preço</strong>
          <p>Defina o preço de pelo menos um serviço na tabela para montar a proposta.</p>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Proposta em 3 etapas" onClose={onClose} size="xl">
      <div className="prop-top">
        <label className="field">
          <span>Serviço</span>
          <select className="select" value={entry.id} onChange={(e) => setEntryId(e.target.value)} data-testid="proposal-service">
            {entries.map((e) => (
              <option key={e.id} value={e.id}>
                {e.service} · {money(e.price)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Cliente</span>
          <input className="input" list="prop-clients" placeholder="Nome de quem vai receber (opcional)" value={client} onChange={(e) => setClient(e.target.value)} maxLength={80} data-testid="proposal-client" />
          <datalist id="prop-clients">
            {data.customers.map((c) => (
              <option key={c.id} value={c.contact_name || c.company}>
                {c.contact_name ? c.company : ''}
              </option>
            ))}
          </datalist>
        </label>
        <label className="field prop-days">
          <span>Validade da oferta final</span>
          <select className="select" value={prefs.validDays} onChange={(e) => { const p = { ...prefs, validDays: Number(e.target.value) }; setPrefs(p); savePrefs(p); }}>
            {[1, 2, 3, 5, 7, 10, 15].map((n) => (
              <option key={n} value={n}>{n === 1 ? '1 dia' : `${n} dias`}</option>
            ))}
          </select>
        </label>
      </div>
      {/* keyed by service: switching service starts the three stages fresh */}
      <Stages key={entry.id} entry={entry} client={client} phone={customer?.phone} prefs={prefs} setPrefs={(p) => { setPrefs(p); savePrefs(p); }} />
      <details className="prop-help">
        <summary>Como editar as mensagens</summary>
        <p>
          Escreva direto na caixa de cada etapa e copie. Para usar o seu texto em todas as próximas propostas, toque em <b>Salvar como modelo</b>: o nome do
          cliente, o serviço, os preços e a data viram campos automáticos de novo. Campos disponíveis:{' '}
          {PLACEHOLDERS.map((p) => (
            <code key={p.key} title={p.label}>{`{${p.key}}`}</code>
          ))}
          . Os modelos ficam guardados neste navegador.
        </p>
      </details>
    </Modal>
  );
}

function Stages({ entry, client, phone, prefs, setPrefs }: { entry: PricingEntry; client: string; phone?: string; prefs: ReturnType<typeof loadPrefs>; setPrefs: (p: ReturnType<typeof loadPrefs>) => void }) {
  const [prices, setPrices] = useState(() => suggestPrices(entry, prefs.pcts));
  const ctx = (id: StageId) => ({ entry, price: prices[id], client, validDays: prefs.validDays });
  const auto = (id: StageId) => render(prefs.templates[id], ctx(id));
  // a message follows prices and the client name until the user writes in it
  const [edited, setEdited] = useState<Partial<Record<StageId, string>>>({});
  const text = (id: StageId) => edited[id] ?? auto(id);
  const order = STAGES.map((s) => s.id);
  const problem = (id: StageId) => {
    const i = order.indexOf(id);
    if (prices[id] <= 0) return 'Defina um valor';
    if (i > 0 && prices[id] > prices[order[i - 1]]) return `Maior que a etapa ${STAGES[i - 1].label.toLowerCase()}`;
    return null;
  };

  return (
    <div className="prop-stages">
      {STAGES.map((s, i) => {
        const p = prices[s.id];
        const off = entry.price ? Math.round((1 - p / entry.price) * 100) : 0;
        const err = problem(s.id);
        return (
          <section key={s.id} className="prop-stage" data-stage={s.id} data-testid={`stage-${s.id}`}>
            <header className="prop-stage-head">
              <span className="prop-step num">{i + 1}</span>
              <div className="prop-stage-name">
                <b>{s.label}</b>
                <span className="faint">{s.hint}</span>
              </div>
            </header>
            <div className="prop-price">
              <span className="prop-price-value num" data-testid={`price-${s.id}`}>{money(p)}</span>
              {off > 0 ? <span className="prop-off num">−{off}%</span> : <span className="prop-off plain">preço da tabela</span>}
            </div>
            <div className="prop-meter" aria-hidden>
              <i style={{ transform: `scaleX(${entry.price ? Math.min(1, p / entry.price) : 0})` }} />
            </div>
            <div className="prop-edit">
              <MoneyInput value={p} onChange={(v) => setPrices((x) => ({ ...x, [s.id]: v ?? 0 }))} />
              <div className="prop-pct">
                <input
                  className="input num"
                  inputMode="numeric"
                  aria-label={`Desconto da etapa ${s.label} em %`}
                  value={off}
                  onChange={(e) => {
                    const n = Math.min(90, Math.max(0, Number(e.target.value.replace(/\D/g, '')) || 0));
                    setPrices((x) => ({ ...x, [s.id]: Math.round(entry.price * (1 - n / 100)) }));
                  }}
                />
                <span>% off</span>
              </div>
            </div>
            {err && <div className="prop-err">{err}</div>}
            <textarea
              className="textarea prop-text"
              value={text(s.id)}
              onChange={(e) => setEdited((x) => ({ ...x, [s.id]: e.target.value }))}
              aria-label={`Mensagem da etapa ${s.label}`}
              data-testid={`text-${s.id}`}
              rows={9}
            />
            <div className="prop-actions">
              <CopyButton text={text(s.id)} testid={`copy-${s.id}`} />
              <a className="btn" href={whatsappLink(text(s.id), phone)} target="_blank" rel="noopener noreferrer" title={phone ? `Enviar para ${phone}` : 'Escolher a conversa no WhatsApp'}>
                <MessageCircle /> WhatsApp
              </a>
            </div>
            <div className="prop-more">
              {edited[s.id] != null && edited[s.id] !== auto(s.id) ? (
                <>
                  <button
                    type="button"
                    className="link-btn"
                    data-testid={`save-${s.id}`}
                    onClick={() => {
                      const tpl = toTemplate(edited[s.id]!, ctx(s.id));
                      setPrefs({ ...prefs, templates: { ...prefs.templates, [s.id]: tpl } });
                      setEdited((x) => ({ ...x, [s.id]: undefined }));
                      toast.success(`Modelo da etapa ${s.label} salvo`, { description: 'Vale para as próximas propostas de qualquer serviço.' });
                    }}
                  >
                    <Save size={13} /> Salvar como modelo
                  </button>
                  <button type="button" className="link-btn" onClick={() => setEdited((x) => ({ ...x, [s.id]: undefined }))}>
                    <RotateCcw size={13} /> Desfazer edição
                  </button>
                </>
              ) : prefs.templates[s.id] !== DEFAULT_TEMPLATES[s.id] ? (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setPrefs({ ...prefs, templates: { ...prefs.templates, [s.id]: DEFAULT_TEMPLATES[s.id] } });
                    toast.success(`Mensagem original da etapa ${s.label} restaurada`);
                  }}
                >
                  <RotateCcw size={13} /> Voltar ao texto original
                </button>
              ) : (
                <span className="faint">Edite o texto à vontade antes de copiar.</span>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Copy with a visible "Copiado" state: the icon swaps to a check for a moment. */
function CopyButton({ text, testid }: { text: string; testid: string }) {
  const [done, setDone] = useState(false);
  const t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  return (
    <Button
      variant="primary"
      className="prop-copy"
      data-done={done}
      data-testid={testid}
      icon={
        <span className="swap" data-on={done}>
          <Copy />
          <Check />
        </span>
      }
      onClick={async () => {
        if (!(await copyText(text))) return void toast.error('Não foi possível copiar');
        setDone(true);
        clearTimeout(t.current);
        t.current = window.setTimeout(() => setDone(false), 1400);
      }}
    >
      {done ? 'Copiado' : 'Copiar'}
    </Button>
  );
}
