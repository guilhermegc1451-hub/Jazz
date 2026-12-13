import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, CalendarClock, ClipboardCopy, MessageCircle, Plus, Radar, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Tween } from '../../components/CountUp';
import { LineChart, MonthBars } from '../../components/charts';
import { Button, Modal, Segmented } from '../../components/ui';
import { daysBetween, today } from '../../lib/format';
import { approachLink, approachText, CURRENCIES, fmtCurrency, type Currency, type JazzSettings } from '../../lib/jazz-settings';
import { usePrefs } from '../../lib/hooks';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { useAccess } from '../../lib/user-context';
import { useJazzSettings } from '../../lib/use-jazz-settings';
import { lastMonthsProfit, pctChange, periodRange, periodSeries, PERIODS, profitIn, summaryText, type Period } from '../../lib/wallet';
import { WORKSPACES } from '../../nav';
import { CustomerForm, SaleForm } from './shared';

// Kept for the session: coming back to the dashboard shows the same view.
let sessionPeriod: Period = 180;
let sessionCur: Currency = 'BRL';
let entered = false;
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const ALL = ['0000-01-01', '9999-12-31'] as const;
const compact = (cents: number, cur: Currency, s: JazzSettings) => {
  const v = cur === 'USD' ? cents / s.usd : cur === 'EUR' ? cents / s.eur : cents;
  return new Intl.NumberFormat(cur === 'BRL' ? 'pt-BR' : cur === 'USD' ? 'en-US' : 'de-DE', { style: 'currency', currency: cur, notation: 'compact', maximumFractionDigits: 1 }).format(v / 100);
};
const firstName = (n: string) => n.trim().split(/\s+/)[0] || '';

function Delta({ pct, suffix = '' }: { pct: number; suffix?: string }) {
  const up = pct >= 0;
  return (
    <span className="w-delta num" data-down={!up || undefined}>
      {up ? <ArrowUpRight aria-hidden /> : <ArrowDownLeft aria-hidden />}
      {up ? '+' : ''}
      {pct}%{suffix}
    </span>
  );
}

/** Minha carteira: the top of the personal dashboard, after the user's own JAZZBIT app. */
export function WalletSection() {
  const { data, schema } = useStore();
  const { settings } = useJazzSettings();
  const prefs = usePrefs();
  const { user } = useAccess();
  const [period, setPeriodState] = useState<Period>(sessionPeriod);
  const [cur, setCurState] = useState<Currency>(sessionCur);
  const [form, setForm] = useState<'sale' | 'customer' | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [enter] = useState(() => !entered && !reduced());
  entered = true;
  const chips = useRef<HTMLDivElement>(null);
  // On a phone the period chips scroll sideways: start with the chosen one in view.
  useLayoutEffect(() => {
    const box = chips.current;
    const on = box?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (box && on && on.offsetLeft + on.offsetWidth > box.clientWidth) box.scrollLeft = on.offsetLeft - 16;
  }, []);
  const setPeriod = (p: Period) => setPeriodState((sessionPeriod = p));
  const setCur = (c: Currency) => setCurState((sessionCur = c));

  const now = new Date();
  const t = today();
  const { payments, sales, expenses } = data;
  const fmt = (v: number) => fmtCurrency(v, cur, settings);

  const total = profitIn(payments, sales, expenses, ...ALL);
  const thisMonth = profitIn(payments, sales, expenses, `${t.slice(0, 7)}-01`, t);
  const pm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const pmKey = `${pm.getFullYear()}-${String(pm.getMonth() + 1).padStart(2, '0')}`;
  const lastMonth = profitIn(payments, sales, expenses, `${pmKey}-01`, `${pmKey}-31`);

  const r = periodRange(period, now);
  const P = profitIn(payments, sales, expenses, r.from, r.to);
  const PP = profitIn(payments, sales, expenses, r.prevFrom, r.prevTo);
  const series = useMemo(() => periodSeries(period, now, payments, sales, expenses), [period, payments, sales, expenses, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const months = useMemo(() => lastMonthsProfit(6, now, payments, sales, expenses), [payments, sales, expenses, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const monthsTotal = months.reduce((a, m) => a + m.value, 0);

  const hasLeads = !schema.missingTables.includes('leads');
  const canFollow = hasLeads && !schema.missingColumns.leads?.includes('next_contact');
  const openLeads = data.leads.filter((l) => l.stage !== 'fechado' && l.stage !== 'perdido');
  const follow = canFollow ? openLeads.filter((l) => l.next_contact && l.next_contact <= t).sort((a, b) => a.next_contact!.localeCompare(b.next_contact!)) : [];
  const nome = firstName(user?.name ?? prefs.displayName);

  const copySummary = async () => {
    const top = new Map<string, number>();
    sales.filter((s) => s.status !== 'cancelada' && s.status !== 'negociacao' && s.sale_date >= r.from && s.sale_date <= r.to).forEach((s) => top.set(s.product_name, (top.get(s.product_name) || 0) + 1));
    const best = [...top.entries()].sort((a, b) => b[1] - a[1])[0];
    const label = PERIODS.find((x) => x.days === period)!.long;
    const text = summaryText(label, P, { best, openLeads: hasLeads ? openLeads.length : 0 });
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Resumo copiado');
    } catch {
      setSummary(text);
    }
  };

  return (
    <div className="wallet-grid">
      <div className="stack wallet-col">
        <section className="wallet" aria-label="Minha carteira" data-testid="wallet-card">
          <div className="wallet-card">
            <div className="wallet-top">
              <span className="wallet-brand">
                <img src={WORKSPACES.personal.logo} alt="" width={22} height={22} />
                JAZZBIT
              </span>
              <span className="wallet-chip" aria-hidden />
            </div>
            <div className="wallet-body">
              <span className="wallet-label">Lucro estimado</span>
              <div className="wallet-row">
                <span className="wallet-big" data-testid="wallet-profit">
                  <Tween value={total.profit} format={fmt} initial={enter ? 0 : undefined} duration={enter ? 600 : 320} />
                </span>
                <Delta pct={pctChange(thisMonth.profit, lastMonth.profit)} suffix=" no mês" />
              </div>
              <span className="wallet-sub num" data-testid="wallet-revenue">
                Receita {fmt(total.revenue)}
              </span>
            </div>
          </div>
        </section>
        <div className="wallet-actions" data-testid="wallet-actions">
          <Button icon={<UserPlus />} onClick={() => setForm('customer')}>
            Cliente
          </Button>
          <Button variant="primary" icon={<Plus />} onClick={() => setForm('sale')}>
            Venda
          </Button>
        </div>
        {sales.length === 0 && (
          <div className="wallet-empty">
            <b>Nenhuma venda registrada</b>
            <span>Seus resultados aparecerão aqui.</span>
            <Button size="sm" onClick={() => setForm('sale')}>
              Registrar primeira venda
            </Button>
          </div>
        )}
        {follow.length > 0 && (
          <section className="card follow" data-testid="follow-list">
            <div className="section-head">
              <h2 className="section-title">Para chamar hoje</h2>
              <span className="section-count">{follow.length}</span>
            </div>
            <div className="list">
              {follow.map((l) => {
                const late = daysBetween(l.next_contact!, t);
                const wa = approachLink(l.phone, 'br', approachText(settings.approach, { empresa: l.company || l.name, cidade: l.city || '', nome }));
                return (
                  <div key={l.id} className="follow-row">
                    <a className="follow-main" href={href('personal', 'funil', { open: l.id })}>
                      <CalendarClock aria-hidden />
                      <span className="follow-text">
                        <span className="truncate follow-name">{l.company || l.name}</span>
                        <span className={`faint truncate${late > 0 ? ' tone-warn' : ''}`}>
                          {[l.city, late > 0 ? `Atrasado ${late} ${late === 1 ? 'dia' : 'dias'}` : 'Hoje'].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </a>
                    {wa && (
                      <a className="btn icon ghost" href={wa} target="_blank" rel="noopener noreferrer" aria-label={`Chamar ${l.company || l.name} no WhatsApp`} title="Chamar no WhatsApp">
                        <MessageCircle />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      <section className="card period-card" data-testid="period-card">
        <div className="period-head">
          <span className="eyebrow-dot">Lucro no período</span>
          <div className="wallet-row">
            <span className="period-big" data-testid="period-profit">
              <Tween value={P.profit} format={fmt} />
            </span>
            <Delta pct={pctChange(P.profit, PP.profit)} />
          </div>
        </div>
        <div className="period-controls">
          <div className="scroll-x" ref={chips}>
            <Segmented radio label="Período" value={String(period)} onChange={(v) => setPeriod(Number(v) as Period)} options={PERIODS.map((p) => ({ value: String(p.days), label: p.label }))} />
          </div>
          <Button size="sm" icon={<ClipboardCopy />} onClick={copySummary}>
            Gerar resumo do período
          </Button>
        </div>
        <LineChart
          testid="period-chart"
          labels={series.labels}
          series={[
            { name: 'Lucro', data: series.profit, tone: 'primary', fill: true },
            { name: 'Receita', data: series.revenue, tone: 'muted', dashed: true },
          ]}
          format={fmt}
          axisFormat={(v) => compact(v, cur, settings)}
          ariaLabel={`Lucro e receita, ${PERIODS.find((p) => p.days === period)!.long}`}
        />
        <div className="period-foot">
          <span className="w-pill num">
            Ticket médio <b><Tween value={P.count ? Math.round(P.closedTotal / P.count) : 0} format={fmt} /></b>
          </span>
          <Segmented radio label="Moeda" value={cur} onChange={setCur} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        </div>
      </section>

      <section className="card months-card">
        <div className="section-head">
          <h2 className="section-title">Lucro por mês</h2>
          <span className="spacer" />
          <span className="w-pill">6 meses</span>
        </div>
        <div className="months-total num">
          <Tween value={monthsTotal} format={fmt} />
        </div>
        <MonthBars testid="month-bars" items={months} format={(v) => compact(v, cur, settings)} fullFormat={fmt} />
      </section>

      <section className="next-sale" data-testid="next-sale">
        <h2>Sua próxima venda começa agora.</h2>
        <p>
          {hasLeads
            ? `${openLeads.length} ${openLeads.length === 1 ? 'empresa esperando' : 'empresas esperando'} seu próximo movimento.`
            : 'Encontre empresas sem site perto de você e chame no WhatsApp.'}
        </p>
        <div className="next-sale-actions">
          <a className="btn primary" href={href('personal', 'radar')}>
            <Radar aria-hidden /> Abrir o Radar
          </a>
          <Button onClick={() => setForm('customer')}>Registrar cliente</Button>
        </div>
      </section>

      {form === 'sale' && <SaleForm onClose={() => setForm(null)} />}
      {form === 'customer' && <CustomerForm onClose={() => setForm(null)} />}
      {summary != null && (
        <Modal title="Resumo do período" onClose={() => setSummary(null)}>
          <p className="muted" style={{ marginTop: 0 }}>Não foi possível copiar sozinho. Selecione o texto e copie.</p>
          <textarea className="input textarea" rows={8} readOnly value={summary} onFocus={(e) => e.currentTarget.select()} />
        </Modal>
      )}
    </div>
  );
}
