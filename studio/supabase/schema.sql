-- =====================================================================
-- IDEAL STUDIO — Supabase schema (PostgreSQL)
-- Run once in the Supabase SQL editor. Idempotent where practical.
--
-- One owner, two isolated workspaces, other people only by invite:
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
  insert into public.users (id, email, display_name)
  values (new.id, coalesce(new.email, ''), left(trim(coalesce(new.raw_user_meta_data->>'name', '')), 60))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- workspaces & access ----------
-- One installation = one owner + the people they invite. The first account
-- created becomes the owner of both workspaces; everyone else only gets in
-- with an invite code, and only to the workspaces in that invite.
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
  role text not null default 'owner',
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
alter table public.workspace_members drop constraint if exists workspace_members_role_check;
alter table public.workspace_members add constraint workspace_members_role_check check (role in ('owner', 'admin', 'editor', 'viewer'));
create index if not exists workspace_members_user_idx on public.workspace_members (user_id);

create table if not exists public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  name text not null default '',
  role text not null check (role in ('admin', 'editor')),
  workspace_ids uuid[] not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz
);
-- No policies on purpose: invites are only reachable through the functions below.
alter table public.workspace_invites enable row level security;

-- Membership checks used by every policy. SECURITY DEFINER avoids RLS recursion.
create or replace function public.member_role(ws uuid, uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select m.role from public.workspace_members m where m.workspace_id = ws and m.user_id = uid;
$$;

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
    where m.workspace_id = ws and m.user_id = auth.uid() and m.role in ('owner', 'admin', 'editor')
      and (kind is null or w.slug = kind)
  );
$$;

create or replace function public.can_manage(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.member_role(ws, auth.uid()) in ('owner', 'admin'), false);
$$;

-- Called after every login: creates the two workspaces for the very first
-- account (the owner) and returns who the caller is and what they may open.
drop function if exists public.ensure_workspaces();
create or replace function public.bootstrap() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sessão expirada. Entre novamente.'; end if;
  insert into public.users (id, email) values (uid, coalesce(auth.email(), '')) on conflict (id) do nothing;
  perform pg_advisory_xact_lock(hashtext('ideal-studio:setup'));
  if not exists (select 1 from public.workspaces) then
    insert into public.workspaces (owner_id, slug, name) values
      (uid, 'madeireira', 'Madeireira Ideal'),
      (uid, 'personal', 'Pessoal');
    insert into public.workspace_members (workspace_id, user_id, role)
      select w.id, uid, 'owner' from public.workspaces w where w.owner_id = uid;
  end if;
  return (
    select jsonb_build_object(
      'id', u.id, 'email', u.email, 'name', u.display_name,
      'workspaces', coalesce((
        select jsonb_agg(jsonb_build_object('id', w.id, 'slug', w.slug, 'role', m.role) order by w.created_at)
        from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
        where m.user_id = uid), '[]'::jsonb))
    from public.users u where u.id = uid);
end $$;

-- Readable before login, so the first screen knows whether to offer "create owner".
create or replace function public.setup_state() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('has_owner', exists (select 1 from public.workspaces));
$$;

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
  with check (bucket_id = 'media' and public.can_write(public.storage_ws(name), null));
create policy media_update on storage.objects for update
  using (bucket_id = 'media' and public.can_write(public.storage_ws(name), null));
create policy media_delete on storage.objects for delete
  using (bucket_id = 'media' and public.can_write(public.storage_ws(name), null));

-- ---------- invites & team (owner/admin only) ----------
create or replace function public.invite_code_hash(code text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')), 'hex');
$$;

-- Returns the code ONCE (only its hash is stored). Valid for 7 days, single use.
create or replace function public.create_invite(p_name text, p_role text, p_workspaces uuid[]) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  code text := '';
  i int;
  ws uuid;
begin
  if uid is null then raise exception 'Sessão expirada. Entre novamente.'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Informe o nome da pessoa.'; end if;
  if p_role is null or p_role not in ('admin', 'editor') then raise exception 'Nível de acesso inválido.'; end if;
  if coalesce(array_length(p_workspaces, 1), 0) = 0 then raise exception 'Escolha pelo menos um workspace.'; end if;
  foreach ws in array p_workspaces loop
    if not public.can_manage(ws) then raise exception 'Você não pode convidar para esse workspace.'; end if;
  end loop;
  -- bytes 6 and 8 of a v4 uuid carry version/variant bits: skip them
  foreach i in array array[0, 1, 2, 3, 4, 5, 9, 10] loop
    code := code || substr(alphabet, (get_byte(raw, i) % 32) + 1, 1);
  end loop;
  insert into public.workspace_invites (code_hash, name, role, workspace_ids, created_by)
  values (public.invite_code_hash(code), left(trim(p_name), 60), p_role,
          (select array_agg(distinct x) from unnest(p_workspaces) x), uid);
  return substr(code, 1, 4) || '-' || substr(code, 5, 4);
end $$;

create or replace function public.accept_invite(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  inv public.workspace_invites;
  ws uuid;
begin
  if uid is null then raise exception 'Sessão expirada. Entre novamente.'; end if;
  select * into inv from public.workspace_invites
  where code_hash = public.invite_code_hash(p_code) and used_at is null and expires_at > now()
  for update;
  if not found then raise exception 'Código de convite inválido, expirado ou já usado.'; end if;
  -- the invite is only as good as its creator's access right now
  foreach ws in array inv.workspace_ids loop
    if coalesce(public.member_role(ws, inv.created_by), '') not in ('owner', 'admin') then
      raise exception 'Este convite não é mais válido. Peça um novo.';
    end if;
  end loop;
  insert into public.workspace_members (workspace_id, user_id, role)
    select unnest(inv.workspace_ids), uid, inv.role
  on conflict (workspace_id, user_id) do nothing;
  update public.workspace_invites set used_by = uid, used_at = now() where id = inv.id;
  insert into public.users (id, email, display_name) values (uid, coalesce(auth.email(), ''), inv.name)
  on conflict (id) do update set display_name = case when public.users.display_name = '' then excluded.display_name else public.users.display_name end;
end $$;

-- People and pending invites in the workspaces the caller can see.
create or replace function public.list_team() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sessão expirada. Entre novamente.'; end if;
  return jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(x order by x->>'created_at') from (
        select jsonb_build_object(
          'id', u.id, 'name', u.display_name, 'email', u.email, 'created_at', u.created_at,
          'last_sign_in', (select a.last_sign_in_at from auth.users a where a.id = u.id),
          'role', (array_agg(m.role order by case m.role when 'owner' then 0 when 'admin' then 1 when 'editor' then 2 else 3 end))[1],
          'workspaces', jsonb_agg(w.slug order by w.created_at)) as x
        from public.workspace_members m
        join public.workspaces w on w.id = m.workspace_id
        join public.users u on u.id = m.user_id
        where exists (select 1 from public.workspace_members me where me.workspace_id = m.workspace_id and me.user_id = uid)
          and (m.user_id = uid or exists (select 1 from public.workspace_members me where me.user_id = uid and me.role in ('owner', 'admin')))
        group by u.id) t), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.name, 'role', i.role, 'created_at', i.created_at, 'expires_at', i.expires_at,
        'workspaces', (select jsonb_agg(w.slug order by w.created_at) from public.workspaces w where w.id = any (i.workspace_ids)))
        order by i.created_at)
      from public.workspace_invites i
      where i.used_at is null and i.expires_at > now()
        and exists (select 1 from unnest(i.workspace_ids) x where public.can_manage(x))), '[]'::jsonb));
end $$;

-- Change what another (non-owner) person can open, within the caller's own reach.
create or replace function public.update_member(p_user uuid, p_role text, p_workspaces uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); ws uuid;
begin
  if uid is null then raise exception 'Sessão expirada. Entre novamente.'; end if;
  if p_user = uid then raise exception 'Você não pode alterar o próprio acesso.'; end if;
  if exists (select 1 from public.workspace_members where user_id = p_user and role = 'owner') then
    raise exception 'O acesso do proprietário não pode ser alterado.';
  end if;
  if p_role is null or p_role not in ('admin', 'editor') then raise exception 'Nível de acesso inválido.'; end if;
  if coalesce(array_length(p_workspaces, 1), 0) = 0 then raise exception 'Escolha pelo menos um workspace.'; end if;
  foreach ws in array p_workspaces loop
    if not public.can_manage(ws) then raise exception 'Você não pode liberar esse workspace.'; end if;
  end loop;
  if not exists (select 1 from public.workspace_members m where m.user_id = p_user and public.can_manage(m.workspace_id)) then
    raise exception 'Pessoa não encontrada.';
  end if;
  delete from public.workspace_members m
  where m.user_id = p_user and public.can_manage(m.workspace_id) and not (m.workspace_id = any (p_workspaces));
  insert into public.workspace_members (workspace_id, user_id, role)
    select x, p_user, p_role from unnest(p_workspaces) x
  on conflict (workspace_id, user_id) do update set role = excluded.role;
end $$;

create or replace function public.remove_member(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sessão expirada. Entre novamente.'; end if;
  if p_user = uid then raise exception 'Você não pode remover o próprio acesso.'; end if;
  if exists (select 1 from public.workspace_members where user_id = p_user and role = 'owner') then
    raise exception 'O proprietário não pode ser removido.';
  end if;
  delete from public.workspace_members m where m.user_id = p_user and public.can_manage(m.workspace_id);
end $$;

create or replace function public.revoke_invite(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sessão expirada. Entre novamente.'; end if;
  delete from public.workspace_invites i
  where i.id = p_id and i.used_at is null
    and not exists (select 1 from unnest(i.workspace_ids) x where not public.can_manage(x));
  if not found then raise exception 'Convite não encontrado.'; end if;
end $$;

-- Function permissions: only setup_state is callable before login.
do $$
declare f text;
begin
  foreach f in array array['member_role(uuid, uuid)', 'can_access(uuid, text)', 'can_write(uuid, text)', 'can_manage(uuid)', 'bootstrap()',
                           'create_invite(text, text, uuid[])', 'accept_invite(text)', 'list_team()', 'update_member(uuid, text, uuid[])',
                           'remove_member(uuid)', 'revoke_invite(uuid)'] loop
    execute format('revoke all on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function public.%s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('grant execute on function public.%s to authenticated', f); end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then grant execute on function public.setup_state() to anon; end if;
end $$;

-- ---------- realtime: changes show up on the other person's screen ----------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['marketing_publications','marketing_stories','marketing_media','marketing_ideas','marketing_calendar','instagram_profiles',
                             'customers','website_products','pricing_entries','sales','payments','projects','expenses'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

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

-- Make the API see the new tables and functions right away.
notify pgrst, 'reload schema';

select 'IDEAL STUDIO: banco preparado com sucesso' as resultado;
