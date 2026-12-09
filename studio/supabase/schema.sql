-- =====================================================================
-- IDEAL STUDIO — Supabase schema (PostgreSQL)
-- Run once in the Supabase SQL editor. Idempotent where practical.
--
-- Two isolated workspaces per user:
--   slug 'madeireira' → marketing tables only
--   slug 'personal'   → business (Jazzbit) tables only
-- Row Level Security restricts every row to members of its workspace
-- AND to the right workspace kind, so data can never mix.
-- Money is stored as integer cents (bigint).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- users ----------
create table if not exists public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email) values (new.id, coalesce(new.email, '')) on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- workspaces ----------
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  slug text not null check (slug in ('madeireira', 'personal')),
  name text not null,
  created_at timestamptz not null default now(),
  unique (owner_id, slug)
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

-- Membership check used by every policy. SECURITY DEFINER avoids RLS recursion.
create or replace function public.can_access(ws uuid, kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.workspace_members m
    join public.workspaces w on w.id = m.workspace_id
    where m.workspace_id = ws and m.user_id = auth.uid() and (kind is null or w.slug = kind)
  );
$$;

create or replace function public.can_write(ws uuid, kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.workspace_members m
    join public.workspaces w on w.id = m.workspace_id
    where m.workspace_id = ws and m.user_id = auth.uid() and m.role in ('owner', 'editor') and w.slug = kind
  );
$$;

-- Creates the caller's two workspaces on first login and returns them.
create or replace function public.ensure_workspaces() returns table (id uuid, slug text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  insert into public.workspaces (owner_id, slug, name) values
    (uid, 'madeireira', 'Madeireira Ideal'),
    (uid, 'personal', 'Pessoal')
  on conflict (owner_id, slug) do nothing;
  insert into public.workspace_members (workspace_id, user_id, role)
    select w.id, uid, 'owner' from public.workspaces w where w.owner_id = uid
  on conflict do nothing;
  return query select w.id, w.slug from public.workspaces w where w.owner_id = uid;
end $$;

-- ---------- helpers ----------
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- ---------- marketing (Madeireira Ideal) ----------
create table if not exists public.marketing_publications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  caption text not null default '' check (length(caption) <= 2200),
  category text not null default '',
  status text not null default 'planejado' check (status in ('planejado', 'publicado', 'arquivado')),
  scheduled_at timestamp not null,
  media_path text,
  media_width int,
  media_height int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.marketing_stories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  story_date date not null,
  position int not null default 0,
  media_path text not null,
  media_width int,
  media_height int,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.marketing_media (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  category text not null check (category in ('posts', 'stories', 'banners', 'campanhas', 'produtos', 'referencias', 'outros')),
  path text not null,
  mime text not null default '',
  size bigint not null default 0,
  width int,
  height int,
  tags text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.marketing_ideas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  priority text not null default 'media' check (priority in ('baixa', 'media', 'alta')),
  format text not null default 'post' check (format in ('post', 'carrossel', 'story', 'reels', 'banner', 'campanha')),
  status text not null default 'ideia' check (status in ('ideia', 'producao', 'aprovacao', 'pronto', 'publicado')),
  progress int not null default 0 check (progress between 0 and 100),
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.marketing_calendar (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  note_date date not null,
  title text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.instagram_profiles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces (id) on delete cascade,
  username text not null,
  display_name text not null default '',
  category_label text not null default '',
  bio text not null default '' check (length(bio) <= 150),
  link text not null default '',
  avatar_path text,
  followers_label text not null default '',
  following_label text not null default '',
  planned_order jsonb not null default '[]'::jsonb,
  preview_items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- business (Pessoal / Jazzbit) ----------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  company text not null check (length(trim(company)) > 0),
  contact_name text not null default '',
  email text not null default '',
  phone text not null default '',
  document text not null default '',
  city text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.website_products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  category text not null default '',
  description text not null default '',
  price bigint not null default 0 check (price >= 0),
  promo_price bigint check (promo_price is null or (promo_price >= 0 and promo_price <= price)),
  delivery_days int check (delivery_days is null or delivery_days >= 0),
  cover_path text,
  features jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pricing_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  category text not null,
  service text not null check (length(trim(service)) > 0),
  description text not null default '',
  price bigint not null default 0 check (price >= 0),
  promo_price bigint check (promo_price is null or promo_price >= 0),
  maintenance_fee bigint check (maintenance_fee is null or maintenance_fee >= 0),
  extras jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Sales keep a snapshot of company, product name and amount:
-- changing the catalog price never rewrites historical sales.
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  customer_id uuid references public.customers (id) on delete set null,
  company text not null check (length(trim(company)) > 0),
  contact_name text not null default '',
  product_id uuid references public.website_products (id) on delete set null,
  product_name text not null check (length(trim(product_name)) > 0),
  amount bigint not null check (amount >= 0),
  sale_date date not null,
  payment_method text not null check (payment_method in ('pix', 'dinheiro', 'transferencia', 'cartao', 'outro')),
  status text not null check (status in ('negociacao', 'fechada', 'aguardando', 'pago', 'cancelada')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Only rows here count as received revenue.
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  sale_id uuid not null references public.sales (id) on delete cascade,
  amount bigint not null check (amount > 0),
  paid_at date not null,
  method text not null check (method in ('pix', 'dinheiro', 'transferencia', 'cartao', 'outro')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  customer_id uuid references public.customers (id) on delete set null,
  sale_id uuid references public.sales (id) on delete set null,
  website_type text not null default '',
  value bigint not null default 0 check (value >= 0),
  start_date date,
  deadline date,
  status text not null default 'novo' check (status in ('novo', 'aguardando_info', 'desenvolvimento', 'revisao', 'aprovacao', 'concluido', 'entregue')),
  preview_url text not null default '',
  published_url text not null default '',
  notes text not null default '',
  delivered_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (deadline is null or start_date is null or deadline >= start_date)
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  description text not null check (length(trim(description)) > 0),
  category text not null default '',
  amount bigint not null check (amount > 0),
  expense_date date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Referenced rows must belong to the same workspace.
create or replace function public.assert_same_workspace() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  j jsonb := to_jsonb(new);
  ws uuid := new.workspace_id;
begin
  if j->>'customer_id' is not null
     and not exists (select 1 from customers c where c.id = (j->>'customer_id')::uuid and c.workspace_id = ws) then
    raise exception 'customer belongs to another workspace';
  end if;
  if j->>'product_id' is not null
     and not exists (select 1 from website_products p where p.id = (j->>'product_id')::uuid and p.workspace_id = ws) then
    raise exception 'product belongs to another workspace';
  end if;
  if j->>'sale_id' is not null
     and not exists (select 1 from sales s where s.id = (j->>'sale_id')::uuid and s.workspace_id = ws) then
    raise exception 'sale belongs to another workspace';
  end if;
  return new;
end $$;

-- ---------- indexes, triggers, RLS ----------
do $$
declare
  t text;
  kind text;
begin
  foreach t in array array['marketing_publications','marketing_stories','marketing_media','marketing_ideas','marketing_calendar','instagram_profiles',
                           'customers','website_products','pricing_entries','sales','payments','projects','expenses'] loop
    kind := case when t like 'marketing_%' or t = 'instagram_profiles' then 'madeireira' else 'personal' end;
    execute format('create index if not exists %I on public.%I (workspace_id)', t || '_ws_idx', t);
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists sel on public.%I', t);
    execute format('drop policy if exists ins on public.%I', t);
    execute format('drop policy if exists upd on public.%I', t);
    execute format('drop policy if exists del on public.%I', t);
    execute format('create policy sel on public.%I for select using (public.can_access(workspace_id, %L))', t, kind);
    execute format('create policy ins on public.%I for insert with check (public.can_write(workspace_id, %L))', t, kind);
    execute format('create policy upd on public.%I for update using (public.can_write(workspace_id, %L)) with check (public.can_write(workspace_id, %L))', t, kind, kind);
    execute format('create policy del on public.%I for delete using (public.can_write(workspace_id, %L))', t, kind);
  end loop;
end $$;

drop trigger if exists same_ws on public.sales;
create trigger same_ws before insert or update on public.sales for each row execute function public.assert_same_workspace();
drop trigger if exists same_ws on public.payments;
create trigger same_ws before insert or update on public.payments for each row execute function public.assert_same_workspace();
drop trigger if exists same_ws on public.projects;
create trigger same_ws before insert or update on public.projects for each row execute function public.assert_same_workspace();

create index if not exists sales_customer_idx on public.sales (customer_id);
create index if not exists payments_sale_idx on public.payments (sale_id);
create index if not exists projects_customer_idx on public.projects (customer_id);
create index if not exists publications_date_idx on public.marketing_publications (workspace_id, scheduled_at);
create index if not exists stories_date_idx on public.marketing_stories (workspace_id, story_date, position);

alter table public.users enable row level security;
drop policy if exists own on public.users;
create policy own on public.users for all using (id = auth.uid()) with check (id = auth.uid());

alter table public.workspaces enable row level security;
drop policy if exists member_read on public.workspaces;
create policy member_read on public.workspaces for select using (public.can_access(id, null));

alter table public.workspace_members enable row level security;
drop policy if exists self_read on public.workspace_members;
create policy self_read on public.workspace_members for select using (user_id = auth.uid());

-- ---------- storage: private bucket, one folder per workspace ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 26214400, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic'])
on conflict (id) do nothing;

create or replace function public.storage_ws(object_name text) returns uuid
language sql immutable as $$
  select case when split_part(object_name, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(object_name, '/', 1)::uuid end;
$$;

drop policy if exists media_read on storage.objects;
drop policy if exists media_insert on storage.objects;
drop policy if exists media_update on storage.objects;
drop policy if exists media_delete on storage.objects;
create policy media_read on storage.objects for select
  using (bucket_id = 'media' and public.can_access(public.storage_ws(name), null));
create policy media_insert on storage.objects for insert
  with check (bucket_id = 'media' and public.can_access(public.storage_ws(name), null));
create policy media_update on storage.objects for update
  using (bucket_id = 'media' and public.can_access(public.storage_ws(name), null));
create policy media_delete on storage.objects for delete
  using (bucket_id = 'media' and public.can_access(public.storage_ws(name), null));
