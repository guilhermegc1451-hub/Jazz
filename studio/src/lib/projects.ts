import { daysBetween, fmtDate } from './format';
import type { Project } from './types';

export const ACTIVE = new Set<string>(['novo', 'aguardando_info', 'desenvolvimento', 'revisao', 'aprovacao']);
export const WAITING = new Set<string>(['aguardando_info', 'aprovacao']);

export type Urgency = 'late' | 'soon' | 'waiting' | 'building';
export const URGENCY: { id: Urgency; label: string; hint: string }[] = [
  { id: 'late', label: 'Atrasados', hint: 'Prazo vencido' },
  { id: 'soon', label: 'Vencem em 7 dias', hint: 'Prazo próximo' },
  { id: 'waiting', label: 'Aguardando cliente', hint: 'Informações ou aprovação' },
  { id: 'building', label: 'Em produção', hint: 'Sem pressa de prazo' },
];

/** Where a live project sits in the hierarchy: a missed deadline outranks everything. */
export function urgencyOf(p: Project, t: string): Urgency {
  const d = p.deadline ? daysBetween(t, p.deadline) : null;
  if (d !== null && d < 0) return 'late';
  if (d !== null && d <= 7) return 'soon';
  if (WAITING.has(p.status)) return 'waiting';
  return 'building';
}

export function deadlineLabel(p: Project, t: string) {
  if (!p.deadline) return 'Sem prazo';
  const d = daysBetween(t, p.deadline);
  if (d < 0) return `${-d} d atrasado`;
  if (d === 0) return 'Vence hoje';
  if (d === 1) return 'Vence amanhã';
  if (d <= 7) return `Em ${d} dias`;
  return fmtDate(p.deadline);
}

