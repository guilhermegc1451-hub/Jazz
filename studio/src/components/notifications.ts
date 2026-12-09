import { useMemo, useSyncExternalStore } from 'react';
import { daysBetween, fmtDate, money, today } from '../lib/format';
import { summarize } from '../lib/finance';
import { href } from '../lib/router';
import { useStore } from '../lib/store';

export interface Notice {
  id: string;
  title: string;
  text: string;
  href: string;
  tone: 'bad' | 'warn' | 'accent';
  rank: number;
  seen?: boolean;
}

const KEY = 'ideal-studio:seen-notices';
let seen: Set<string> = new Set(JSON.parse(localStorage.getItem(KEY) || '[]'));
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** Derived, real-time notices: pending payments, deadlines, overdue publications. */
export function useNotifications() {
  const { ws, data } = useStore();
  const seenSnap = useSyncExternalStore(subscribe, () => seen);
  const items = useMemo<Notice[]>(() => {
    const t = today();
    const out: Notice[] = [];
    if (ws === 'personal') {
      const { paid } = summarize(data.sales, data.payments, { from: null, to: null });
      for (const s of data.sales) {
        if (!['fechada', 'aguardando', 'pago'].includes(s.status)) continue;
        const due = s.amount - (paid.get(s.id) || 0);
        if (due <= 0) continue;
        out.push({ id: `pay:${s.id}:${due}`, title: `Pagamento pendente · ${s.company}`, text: `${money(due)} a receber — ${s.product_name}`, href: href('personal', 'vendas', { open: s.id }), tone: 'warn', rank: 2 });
      }
      for (const p of data.projects) {
        if (!p.deadline || p.status === 'concluido' || p.status === 'entregue') continue;
        const d = daysBetween(t, p.deadline);
        if (d > 7) continue;
        out.push({
          id: `deadline:${p.id}:${p.deadline}`,
          title: d < 0 ? `Prazo vencido · ${p.name}` : d === 0 ? `Prazo hoje · ${p.name}` : `Prazo em ${d} dia${d > 1 ? 's' : ''} · ${p.name}`,
          text: `Entrega prevista para ${fmtDate(p.deadline)}`,
          href: href('personal', 'projetos', { open: p.id }),
          tone: d < 0 ? 'bad' : 'warn',
          rank: d < 0 ? 0 : 1,
        });
      }
    } else {
      for (const p of data.marketing_publications) {
        if (p.status !== 'planejado') continue;
        const day = p.scheduled_at.slice(0, 10);
        if (day < t)
          out.push({ id: `late:${p.id}:${p.scheduled_at}`, title: `Publicação atrasada · ${p.title}`, text: `Planejada para ${fmtDate(day)} e ainda não marcada como publicada`, href: href('madeireira', 'publicacoes', { open: p.id }), tone: 'bad', rank: 0 });
        else if (day === t) out.push({ id: `today:${p.id}:${p.scheduled_at}`, title: `Publicar hoje · ${p.title}`, text: `Horário: ${p.scheduled_at.slice(11, 16)}`, href: href('madeireira', 'publicacoes', { open: p.id }), tone: 'accent', rank: 1 });
      }
      for (const i of data.marketing_ideas) {
        if (!i.due_date || i.status === 'publicado') continue;
        const d = daysBetween(t, i.due_date);
        if (d <= 3) out.push({ id: `idea:${i.id}:${i.due_date}`, title: `${d < 0 ? 'Ideia com prazo vencido' : 'Prazo próximo'} · ${i.title}`, text: `Data limite ${fmtDate(i.due_date)}`, href: href('madeireira', 'planejamento', { open: i.id }), tone: d < 0 ? 'bad' : 'warn', rank: 2 });
      }
    }
    return out.map((n) => ({ ...n, seen: seenSnap.has(n.id) }));
  }, [ws, data, seenSnap]);

  return {
    items,
    unseen: items.filter((i) => !i.seen).length,
    markSeen: () => {
      seen = new Set([...seen, ...items.map((i) => i.id)].slice(-500));
      localStorage.setItem(KEY, JSON.stringify([...seen]));
      subs.forEach((f) => f());
    },
  };
}
