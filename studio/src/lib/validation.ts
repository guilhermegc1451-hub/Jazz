import type { TableMap, TableName } from './types';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^https?:\/\/\S+$/i;

type Row = Record<string, unknown>;
const str = (r: Row, k: string) => String(r[k] ?? '').trim();
const cents = (v: unknown) => v == null || (Number.isInteger(v) && (v as number) >= 0);

/** Returns a human readable error, or null when the row is valid. */
export function validate<K extends TableName>(table: K, row: Partial<TableMap[K]>): string | null {
  const r = row as Row;
  const has = (k: string) => k in r;
  const need = (k: string, label: string) => (has(k) && !str(r, k) ? `${label} é obrigatório.` : null);
  const date = (k: string, label: string, required = false) => {
    if (!has(k)) return null;
    const v = r[k];
    if (v == null || v === '') return required ? `${label} é obrigatória.` : null;
    return DATE.test(String(v)) ? null : `${label} inválida.`;
  };
  const money = (k: string, label: string) => (has(k) && !cents(r[k]) ? `${label} inválido.` : null);
  const url = (k: string, label: string) => (has(k) && str(r, k) && !URL_RE.test(str(r, k)) ? `${label} deve começar com http:// ou https://` : null);

  const checks: (string | null)[] = [];
  switch (table) {
    case 'marketing_publications':
      checks.push(need('title', 'Título'));
      if (has('scheduled_at') && !DATETIME.test(str(r, 'scheduled_at'))) checks.push('Data e hora de publicação inválidas.');
      break;
    case 'marketing_stories':
      checks.push(date('story_date', 'Data', true), need('media_path', 'Imagem'));
      break;
    case 'marketing_media':
      checks.push(need('name', 'Nome'), need('path', 'Arquivo'));
      break;
    case 'marketing_ideas':
      checks.push(need('title', 'Título'), date('due_date', 'Data limite'));
      if (has('progress')) {
        const p = Number(r.progress);
        if (!Number.isFinite(p) || p < 0 || p > 100) checks.push('Progresso deve estar entre 0 e 100.');
      }
      break;
    case 'marketing_calendar':
      checks.push(need('title', 'Título'), date('note_date', 'Data', true));
      break;
    case 'instagram_profiles':
      checks.push(need('username', 'Nome de usuário'));
      if (has('username') && !/^[a-z0-9._]{1,30}$/i.test(str(r, 'username'))) checks.push('Nome de usuário: use letras, números, ponto ou _ (máx. 30).');
      break;
    case 'customers':
      checks.push(need('company', 'Empresa ou cliente'));
      if (has('email') && str(r, 'email') && !EMAIL.test(str(r, 'email'))) checks.push('E-mail inválido.');
      break;
    case 'website_products':
      checks.push(need('name', 'Nome'), money('price', 'Preço'), money('promo_price', 'Preço promocional'));
      if (r.promo_price != null && r.price != null && (r.promo_price as number) > (r.price as number))
        checks.push('O preço promocional deve ser menor que o preço padrão.');
      if (has('delivery_days') && r.delivery_days != null && (!Number.isInteger(r.delivery_days) || (r.delivery_days as number) < 0))
        checks.push('Prazo de entrega inválido.');
      break;
    case 'pricing_entries':
      checks.push(need('service', 'Serviço'), need('category', 'Categoria'), money('price', 'Preço'), money('promo_price', 'Preço promocional'), money('maintenance_fee', 'Manutenção'));
      break;
    case 'sales':
      checks.push(need('company', 'Empresa ou cliente'), need('product_name', 'Site vendido'), money('amount', 'Valor'), date('sale_date', 'Data da venda', true));
      break;
    case 'payments':
      checks.push(need('sale_id', 'Venda'), date('paid_at', 'Data do pagamento', true));
      if (has('amount') && (!Number.isInteger(r.amount) || (r.amount as number) <= 0)) checks.push('Valor do pagamento deve ser maior que zero.');
      break;
    case 'projects':
      checks.push(need('name', 'Nome do projeto'), money('value', 'Valor'), date('start_date', 'Data de início'), date('deadline', 'Prazo'), url('preview_url', 'Link de preview'), url('published_url', 'Link publicado'));
      if (r.start_date && r.deadline && String(r.deadline) < String(r.start_date)) checks.push('O prazo não pode ser anterior ao início.');
      break;
    case 'leads':
      checks.push(need('name', 'Nome'), money('value', 'Valor'));
      break;
    case 'prospect_searches':
      checks.push(need('label', 'Nome da busca'));
      break;
    case 'expenses':
      checks.push(need('description', 'Descrição'), date('expense_date', 'Data', true));
      if (has('amount') && (!Number.isInteger(r.amount) || (r.amount as number) <= 0)) checks.push('Valor da despesa deve ser maior que zero.');
      break;
  }
  return checks.find(Boolean) ?? null;
}
