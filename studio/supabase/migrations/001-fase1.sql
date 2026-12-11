-- =====================================================================
-- IDEAL STUDIO · Atualização do banco — Fase 1
-- Funil de leads (Pessoal) e tipo do post (Marketing).
-- Só ACRESCENTA: não apaga, não limpa e não altera nada que já existe.
-- Pode rodar mais de uma vez sem problema.
-- =====================================================================

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  company text not null default '',
  phone text not null default '',
  source text not null default '',
  product_id uuid references public.website_products (id) on delete set null,
  value bigint not null default 0 check (value >= 0),
  notes text not null default '',
  stage text not null default 'prospeccao' check (stage in ('prospeccao', 'whatsapp', 'proposta', 'fechado', 'perdido')),
  position double precision not null default 0,
  stage_changed_at timestamptz not null default now(),
  customer_id uuid references public.customers (id) on delete set null,
  sale_id uuid references public.sales (id) on delete set null,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists leads_ws_idx on public.leads (workspace_id);
drop trigger if exists touch on public.leads;
create trigger touch before update on public.leads for each row execute function public.touch_updated_at();
drop trigger if exists same_ws on public.leads;
create trigger same_ws before insert or update on public.leads for each row execute function public.assert_same_workspace();

alter table public.leads enable row level security;
drop policy if exists sel on public.leads;
drop policy if exists ins on public.leads;
drop policy if exists upd on public.leads;
drop policy if exists del on public.leads;
create policy sel on public.leads for select using (public.can_access(workspace_id, 'personal'));
create policy ins on public.leads for insert with check (public.can_write(workspace_id, 'personal'));
create policy upd on public.leads for update using (public.can_write(workspace_id, 'personal')) with check (public.can_write(workspace_id, 'personal'));
create policy del on public.leads for delete using (public.can_write(workspace_id, 'personal'));

alter table public.marketing_publications
  add column if not exists format text not null default 'feed' check (format in ('feed', 'reels', 'story', 'carrossel'));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'leads') then
    alter publication supabase_realtime add table public.leads;
  end if;
end $$;

notify pgrst, 'reload schema';

select 'IDEAL STUDIO: Fase 1 aplicada com sucesso' as resultado;
