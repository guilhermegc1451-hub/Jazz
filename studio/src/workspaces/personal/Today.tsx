import { useEffect, useState } from 'react';
import { Plus, Receipt } from 'lucide-react';
import { Tween } from '../../components/CountUp';
import { LineChart } from '../../components/charts';
import { Badge, Button, Empty } from '../../components/ui';
import { money } from '../../lib/format';
import { usePrefs } from '../../lib/hooks';
import { SALE_STATUS_LABEL, SALE_TONE } from '../../lib/labels';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { useAccess } from '../../lib/user-context';
import { pctChange, todaySales } from '../../lib/wallet';
import { SaleForm } from './shared';

const pad = (n: number) => String(n).padStart(2, '0');
function gmt(d: Date) {
  const off = -d.getTimezoneOffset();
  const h = Math.floor(Math.abs(off) / 60);
  const m = Math.abs(off) % 60;
  return `GMT${off < 0 ? '-' : '+'}${pad(h)}${m ? `:${pad(m)}` : ''}`;
}
/** created_at is a UTC timestamp: show it in the browser's local time. */
const clock = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const compact = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });

/** Live clock; only this element re-renders every second. */
function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <time className="today-clock num" dateTime={now.toISOString()} data-testid="today-clock">
      <span>{`${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`}</span>
      <i aria-hidden />
      <span>{`${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`}</span>
      <b>{gmt(now)}</b>
    </time>
  );
}

/** Sala de receita: what was sold today, compared with yesterday, hour by hour. */
export function Today() {
  const { data } = useStore();
  const prefs = usePrefs();
  const { user } = useAccess();
  const [newSale, setNewSale] = useState(false);
  // The day only matters to the minute: recompute once a minute, not every tick of the clock.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const t = todaySales(data.sales, now);
  const pct = pctChange(t.total, t.yTotal);
  const hours = Array.from({ length: 24 }, (_, i) => `${i}h`);
  const name = user?.name ?? prefs.displayName;

  return (
    <>
      <header className="today-head">
        <span className="today-eyebrow">
          Sala de receita{name ? <><i aria-hidden /> {name}</> : null}
        </span>
        <h1>Vendas hoje</h1>
        <Clock />
      </header>

      <section className="today-hero" aria-label="Valor vendido hoje">
        <span className="today-label">Valor vendido registrado</span>
        <span className="today-total" data-testid="today-total" style={{ '--len': money(t.total).length } as React.CSSProperties}>
          <Tween value={t.total} format={money} />
        </span>
        <span className="today-compare" data-testid="today-compare">
          <b data-down={pct < 0 || undefined}>
            {pct >= 0 ? '+' : ''}
            {pct}%
          </b>{' '}
          vs. ontem <i aria-hidden /> {t.count} {t.count === 1 ? 'venda' : 'vendas'}
        </span>
      </section>

      <section className="card today-trend">
        <span className="today-kicker">Desempenho por horário</span>
        <h2>Tendência de vendas</h2>
        <p className="muted">Vendas registradas ao longo do dia, somadas hora a hora.</p>
        <LineChart
          testid="today-chart"
          labels={hours}
          series={[
            { name: 'Hoje', data: t.hourly, tone: 'primary', fill: true },
            { name: 'Ontem', data: t.yHourly, tone: 'muted', dashed: true },
          ]}
          format={money}
          axisFormat={(v) => compact.format(v / 100)}
          height={240}
          ariaLabel="Vendas acumuladas por hora, hoje e ontem"
        />
      </section>

      <section className="card" data-testid="today-list">
        <div className="section-head">
          <h2 className="section-title">Vendas de hoje</h2>
          <span className="section-count">{t.count}</span>
          <span className="spacer" />
          <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setNewSale(true)}>
            Venda
          </Button>
        </div>
        {t.today.length === 0 ? (
          <Empty icon={<Receipt />} title="Nenhuma venda hoje" text="Quando fechar uma venda, registre aqui e acompanhe o dia." action={<Button variant="primary" icon={<Plus />} onClick={() => setNewSale(true)}>Registrar venda</Button>} />
        ) : (
          <div className="list">
            {t.today.map((s) => (
              <a key={s.id} className="list-row sale-line" href={href('personal', 'vendas', { open: s.id })}>
                <div className="sale-line-body">
                  <div className="truncate sale-line-title">{s.company}</div>
                  <div className="meta truncate">
                    {s.product_name} · registrada às {clock(s.created_at)}
                  </div>
                </div>
                <div className="sale-line-amount">
                  <div className="num">{money(s.amount)}</div>
                </div>
                <Badge tone={SALE_TONE[s.status]}>{SALE_STATUS_LABEL[s.status]}</Badge>
              </a>
            ))}
          </div>
        )}
      </section>
      {newSale && <SaleForm onClose={() => setNewSale(false)} />}
    </>
  );
}
