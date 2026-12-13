-- =====================================================================
-- IDEAL STUDIO · Atualização do banco — Fase 3
-- Carteira, Radar de prospecção e Ajustes (Pessoal).
-- Só ACRESCENTA: não apaga, não limpa e não altera nada que já existe.
-- Pode rodar mais de uma vez sem problema.
-- (Precisa da Fase 1 antes: o "Copiar SQL" do painel já junta as duas.)
-- =====================================================================

alter table public.leads add column if not exists city text not null default '';
alter table public.leads add column if not exists next_contact date;
alter table public.leads add column if not exists osm_ref text not null default '';

create table if not exists public.workspace_settings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists touch on public.workspace_settings;
create trigger touch before update on public.workspace_settings for each row execute function public.touch_updated_at();

alter table public.workspace_settings enable row level security;
drop policy if exists sel on public.workspace_settings;
drop policy if exists ins on public.workspace_settings;
drop policy if exists upd on public.workspace_settings;
drop policy if exists del on public.workspace_settings;
create policy sel on public.workspace_settings for select using (public.can_access(workspace_id, null));
create policy ins on public.workspace_settings for insert with check (public.can_write(workspace_id, null));
create policy upd on public.workspace_settings for update using (public.can_write(workspace_id, null)) with check (public.can_write(workspace_id, null));
create policy del on public.workspace_settings for delete using (public.can_write(workspace_id, null));

create table if not exists public.prospect_searches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  label text not null check (length(trim(label)) > 0),
  country text not null default 'br',
  segment text not null default '',
  results jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists prospect_searches_ws_idx on public.prospect_searches (workspace_id);
drop trigger if exists touch on public.prospect_searches;
create trigger touch before update on public.prospect_searches for each row execute function public.touch_updated_at();

alter table public.prospect_searches enable row level security;
drop policy if exists sel on public.prospect_searches;
drop policy if exists ins on public.prospect_searches;
drop policy if exists upd on public.prospect_searches;
drop policy if exists del on public.prospect_searches;
create policy sel on public.prospect_searches for select using (public.can_access(workspace_id, 'personal'));
create policy ins on public.prospect_searches for insert with check (public.can_write(workspace_id, 'personal'));
create policy upd on public.prospect_searches for update using (public.can_write(workspace_id, 'personal')) with check (public.can_write(workspace_id, 'personal'));
create policy del on public.prospect_searches for delete using (public.can_write(workspace_id, 'personal'));

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['workspace_settings', 'prospect_searches'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

notify pgrst, 'reload schema';

select 'IDEAL STUDIO: Fase 3 aplicada com sucesso' as resultado;
