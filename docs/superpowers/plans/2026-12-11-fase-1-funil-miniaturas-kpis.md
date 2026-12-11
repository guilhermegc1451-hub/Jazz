# Fase 1 — Miniaturas, Funil de leads, Count-up e Skeletons · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar a Fase 1 do design.
- Miniaturas reais de posts (Dashboard "Esta semana" e Calendário).
- Funil de leads arrastável, em que "Fechado" cria cliente e venda.
- Count-up nos KPIs.
- Skeletons no lugar do spinner.
- Detecção de banco desatualizado.

**Architecture:**
- **Migration** aditiva `001-fase1.sql`: tabela `leads` e coluna `marketing_publications.format`.
- **Backends** reportam tabela ou coluna ausente com um erro tipado. O store guarda isso em `schema`, remove colunas ausentes ao salvar e esconde o recurso.
- **Lógica pura** em `src/lib/leads.ts` e `src/lib/countup.ts`, testada com Vitest.
- **Kanban genérico** com @dnd-kit, reutilizado na Fase 3.

**Tech Stack:** React 19, TS, Vite 8, Vitest 5 (novo, dev), @dnd-kit/core 6 + @dnd-kit/sortable 10 (novos), Playwright (já instalado) contra o Supabase falso local.

**Spec:** `docs/superpowers/specs/2026-12-11-ideal-studio-evolucao-design.md`

## Global Constraints

- Nada de dados fictícios. Estados vazios dizem o próximo passo.
- Nenhum botão decorativo.
- Banco só com acréscimos, por migration idempotente com RLS `can_access` / `can_write`. Nunca apagar, limpar, recriar nem mudar IDs ou policies existentes.
- Animação 150–400 ms (count-up: ~600 ms, pedido explícito), só `transform` / `opacity`, interrompível. Com `prefers-reduced-motion: reduce`, nada se move.
- Sem layout shift: skeleton ocupa a caixa final; números com `font-variant-numeric: tabular-nums`.
- Celular: alvos ≥ 44 px, arrastar por toque com atraso de 200 ms (para não roubar a rolagem).
- Textos da interface em pt-BR. Dinheiro em centavos (`money()` de `src/lib/format.ts`).
- Nunca tocar `/home/user/Jazz/index.html`. Nenhuma chave secreta no frontend.
- Commits terminam com as duas linhas `Co-Authored-By` e `Claude-Session` da sessão. Sem identificador de modelo.

## Review Focus

1. **Supabase sem a migration rodada.** App inteiro carrega normalmente. O Funil mostra o aviso com o SQL. Salvar uma publicação funciona sem `format`. Testes: Task 2 e Task 8 (rodada com banco antigo).
2. **Soltar lead em "Fechado" e cancelar o diálogo.** O cartão volta para a coluna de origem, e nada é criado. Teste: Task 6.
3. **Fechar lead cujo telefone já é de um cliente.** Reaproveita o cliente, não duplica. Teste: Task 3 (`matchCustomer`) e Task 6.
4. **Falha ao criar a venda depois do cliente.** Lead não vai para Fechado, toast explica que o cliente foi criado e a venda não. Teste: Task 3 (`closeLeadFlow` com `createSale` que rejeita).
5. **Publicação sem imagem ou com imagem quebrada** na faixa e no calendário. Mostra o quadrado com a inicial e a cor do tipo, sem buraco nem shift. Teste: Task 7.

---

### Task 1: Vitest

**Files:**
- Modify: `studio/package.json` (devDeps `vitest@^5.1.2`; script `"test": "vitest run"`)
- Create: `studio/vitest.config.ts` (`environment: 'node'`, `include: ['src/**/*.test.ts']`)
- Test: `studio/src/lib/format.test.ts`

- [ ] **Step 1:** Escrever `format.test.ts` com `expect(money(123456)).toMatch(/R\$\s1\.234,56/)`.
- [ ] **Step 2:** `cd studio && npm i -D vitest@^5.1.2 && npm test`. Esperado: 1 passed.
- [ ] **Step 3:** `npx tsc -b` limpo (adicionar `"types": ["vitest/globals"]` só se usar globals; preferir `import { describe, it, expect } from 'vitest'`).
- [ ] **Step 4:** Commit `test: add vitest for pure helpers`.

### Task 2: Migration, tipos e detecção de banco desatualizado

**Files:**
- Create: `studio/supabase/migrations/001-fase1.sql`
- Modify: `studio/supabase/schema.sql` (acrescentar o mesmo bloco no fim, para instalações novas)
- Modify: `studio/src/lib/types.ts`, `studio/src/lib/backend/types.ts`, `studio/src/lib/backend/supabase.ts`, `studio/src/lib/backend/local.ts` (`DB_VERSION = 2`), `studio/src/lib/store.tsx`, `studio/src/lib/validation.ts`
- Create: `studio/src/lib/schema.ts`, `studio/src/components/SchemaNotice.tsx`
- Test: `studio/src/lib/schema.test.ts`

**Interfaces:**
- Produces, em `types.ts`:
  - `PUBLICATION_FORMATS = ['feed','reels','story','carrossel'] as const`, `PublicationFormat`.
  - `Publication.format?: PublicationFormat` (opcional: linhas antigas e bancos sem a coluna).
  - `LEAD_STAGES = ['prospeccao','whatsapp','proposta','fechado','perdido'] as const`, `LeadStage`.
  - `Lead extends BaseRow { name: string; company: string; phone: string; source: string; product_id: string|null; value: number; notes: string; stage: LeadStage; position: number; stage_changed_at: string; customer_id: string|null; sale_id: string|null; closed_at: string|null }`.
  - `TableMap.leads: Lead`; `WORKSPACE_TABLES.personal` ganha `'leads'` no fim.
- Produces, em `backend/types.ts`:
  - `class MissingSchemaError extends BackendError { constructor(public table: string, public column?: string) }`.
  - `Backend.probeColumn?(table: TableName, column: string): Promise<boolean>`.
- Produces, em `schema.ts`:
  - `OPTIONAL: { table: TableName; column?: string; phase: 1 }[]` com `{table:'leads'}` e `{table:'marketing_publications', column:'format'}`.
  - `isMissingSchema(e: {code?: string; message?: string}): boolean`: códigos `PGRST205`, `42P01`, `PGRST204`, `42703`, ou mensagem "does not exist" / "Could not find the".
  - `stripMissing<T>(row: T, missingCols: string[]): T`.
  - `type SchemaState = { missingTables: TableName[]; missingColumns: Record<string, string[]> }`.
- Produces, no store: `schema: SchemaState`, e `create` / `update` aplicam `stripMissing`.
- Produces, em `SchemaNotice.tsx`:
  - `<SchemaNotice phase={1} />`: card com texto "Falta rodar a atualização do banco da Fase 1", botão "Copiar SQL" (conteúdo de `001-fase1.sql` via `import sql from '../../supabase/migrations/001-fase1.sql?raw'`) e passos "Supabase → SQL Editor → colar → Run".
  - Só renderiza quando `schema` tem algo ausente da fase.

- [ ] **Step 1: Teste**

  ```ts
  expect(isMissingSchema({ code: 'PGRST205' })).toBe(true);
  expect(isMissingSchema({ code: '42703' })).toBe(true);
  expect(isMissingSchema({ message: 'permission denied' })).toBe(false);
  expect(stripMissing({ title: 'a', format: 'feed' }, ['format'])).toEqual({ title: 'a' });
  ```

- [ ] **Step 2:** `npm test`. Esperado: FAIL (módulo inexistente).
- [ ] **Step 3: Implementar a migration**
  - `create table if not exists public.leads (...)`, com colunas e defaults do tipo `Lead`:
    - `stage` com check nos 5 valores, default `'prospeccao'`;
    - `value bigint default 0`, `position double precision default 0`, `stage_changed_at timestamptz default now()`;
    - FKs `customer_id → customers(id) on delete set null`, `sale_id → sales(id) on delete set null`, `product_id → website_products(id) on delete set null`.
  - Índice em `workspace_id` e trigger `touch_updated_at`.
  - `enable row level security` e as 4 policies `sel` / `ins` / `upd` / `del` com `drop policy if exists` antes, copiando a forma do loop existente (kind `'personal'`).
  - `alter table public.marketing_publications add column if not exists format text not null default 'feed' check (format in ('feed','reels','story','carrossel'))`.
  - Incluir `leads` na publicação realtime se o schema já usa `supabase_realtime` para as outras tabelas (seguir o que `schema.sql` faz).
- [ ] **Step 4: Implementar a detecção**
  - `SupabaseBackend.list` lança `MissingSchemaError(table)` quando `isMissingSchema(error)`. `probeColumn` faz `select(column).limit(0)`.
  - No `DataProvider`, para cada item de `OPTIONAL`:
    - tabela ausente → `[]` e entra em `missingTables`;
    - coluna ausente → entra em `missingColumns`.
  - O probe só roda no Supabase; no local tudo existe.
  - Um erro que não é de schema continua indo para `error` como hoje.
- [ ] **Step 5:** `validation.ts` ganha `case 'leads'`: nome obrigatório, valor ≥ 0. `NOUN.leads = ['Lead','m']`, `EMPTY.leads = []`.
- [ ] **Step 6:** `npm test && npx tsc -b`. Esperado: tudo passa.
- [ ] **Step 7: Banco antigo** (sem a migration): `bash $S/reset.sh`, depois rodar `e2e-sb` e `quick-sb`. Esperado: passam (app não quebra; salvar publicação funciona).
- [ ] **Step 8:** Commit `feat(db): phase 1 migration (leads, publication format) with missing-schema detection`.

### Task 3: Regras do funil (puro)

**Files:**
- Create: `studio/src/lib/leads.ts`
- Test: `studio/src/lib/leads.test.ts`

**Interfaces** (`leads.ts`):
- `BOARD_STAGES: LeadStage[] = ['prospeccao','whatsapp','proposta','fechado']`.
- `STAGE_LABEL: Record<LeadStage,string>` = Prospecção, Contato WhatsApp, Proposta, Fechado, Perdido.
- `funnelStats(leads: Lead[]): { byStage: Record<LeadStage,{count:number; total:number}>; conversion: number | null }`: conversão = fechado ÷ (todos exceto zero leads); `null` sem leads.
- `daysInStage(l: Lead, today: Date): number`, a partir de `stage_changed_at`, em dias inteiros.
- `positionBetween(before?: number, after?: number): number`: meio; sem vizinhos 1000; só antes → +1000; só depois → −1000.
- `matchCustomer(customers: Customer[], lead: Pick<Lead,'phone'|'company'|'name'>): Customer | null`:
  - primeiro por telefone, comparando só dígitos (últimos 10–11) e só quando o lead tem ≥ 10 dígitos;
  - depois por `company` ou `contact_name`, normalizado (minúsculas, sem acento, espaços colapsados).
- `closeLeadFlow(input: { lead: Lead; customers: Customer[]; amount: number; productId: string|null; productName: string; today: string }, io: { createCustomer(r: NewRow<Customer>): Promise<Customer>; createSale(r: NewRow<Sale>): Promise<Sale>; updateLead(id: string, p: Partial<NewRow<Lead>>): Promise<unknown> }): Promise<{ ok: true; customerCreated: boolean } | { ok: false; step: 'customer'|'sale'|'lead'; customerCreated: boolean; message: string }>`.
  - Ordem: cliente (reaproveita se `matchCustomer`) → venda (`status:'fechada'`, `payment_method:'pix'`, `sale_date: today`, snapshots `company` / `contact_name` / `product_name`) → lead (`stage:'fechado'`, `customer_id`, `sale_id`, `closed_at`, `stage_changed_at`).
  - Para na primeira falha e devolve `step`.

- [ ] **Step 1: Testes**
  - `funnelStats`: 3 leads (2 prospecção de 100 e 200, 1 fechado de 500) → `byStage.prospeccao = {count:2,total:300}`, `conversion = 1/3`. Lista vazia → `conversion === null`.
  - `positionBetween(1000, 2000) === 1500`; `positionBetween(undefined, undefined) === 1000`; `positionBetween(3000) === 4000`; `positionBetween(undefined, 500) === -500`.
  - `matchCustomer`:
    - telefone `'(11) 98888-7777'` casa com cliente `'11988887777'`;
    - `'Padaria São João'` casa com `'padaria sao joao '`;
    - telefone de 8 dígitos não casa por telefone.
  - `closeLeadFlow`:
    - com cliente existente → `createCustomer` não chamado, `createSale` recebe `customer_id` existente e `status 'fechada'`;
    - `createSale` rejeitando → `{ok:false, step:'sale', customerCreated:true}` e `updateLead` não chamado.
- [ ] **Step 2:** `npm test`. Esperado: FAIL.
- [ ] **Step 3:** Implementar as assinaturas acima.
- [ ] **Step 4:** `npm test`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(leads): funnel rules, customer matching and close flow`.

### Task 4: Count-up e skeletons

**Files:**
- Create: `studio/src/lib/countup.ts`, `studio/src/components/CountUp.tsx`, `studio/src/components/Skeleton.tsx`
- Modify: `studio/src/App.tsx` (Guard), os dois `Dashboard.tsx` (KPIs), `studio/src/styles/app.css`
- Test: `studio/src/lib/countup.test.ts`

**Interfaces:**
- `countUpAt(target: number, t: number): number`: `t` de 0 a 1, ease-out `1-(1-t)^3`, arredondado para inteiro (centavos também são inteiros). `t >= 1` → `target`.
- `<CountUp value: number; format?: (n:number)=>string; id: string />`
  - Anima de 0 a `value` em 600 ms via `requestAnimationFrame`, só se `id` ainda não está no `Set` de módulo `seen` (primeira carga da sessão).
  - Mudança posterior de `value` → mostra direto.
  - Com reduced-motion → direto.
  - Na desmontagem cancela o rAF.
  - Renderiza `<span className="num">`.
- `<PageSkeleton page: string />`, com variantes por página:
  - `dashboard`: header + 4 KPIs + 2 colunas de cards;
  - `list`: header + barra de filtros + 6 linhas;
  - `grid`: header + 8 quadrados;
  - `board`: header + 4 colunas.
  - Mapa:
    - `dashboard` → dashboard;
    - `instagram`, `midia`, `stories`, `sites` → grid;
    - `planejamento`, `projetos`, `funil` → board;
    - o resto → list.
  - Blocos com shimmer via `opacity` (keyframe 1.2 s alternado). Com reduced-motion, estático.
- O Guard troca o spinner por `<PageSkeleton page={route.page} />` (página vem de `RouteCtx`).

- [ ] **Step 1: Testes**

  ```ts
  expect(countUpAt(1000, 0)).toBe(0);
  expect(countUpAt(1000, 1)).toBe(1000);
  expect(countUpAt(1000, 0.5)).toBe(875);
  expect(countUpAt(7, 2)).toBe(7);
  ```

- [ ] **Step 2:** `npm test`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `countUpAt`, `CountUp`, `PageSkeleton`.
- [ ] **Step 4: Ligar o CountUp nos KPIs**
  - Os 4 KPIs da Madeireira e os 6 do Pessoal passam a usar `<CountUp>`, com `format={money}` nos valores em R$.
  - `id` = `ws:kpi-<nome>`.
  - `.stat-value` ganha `tabular-nums`.
- [ ] **Step 5:** `npm test && npx tsc -b`. Esperado: PASS.
- [ ] **Step 6:** Commit `feat(ui): count-up KPIs and page skeletons`.

### Task 5: Kanban genérico com @dnd-kit

**Files:**
- Modify: `studio/package.json` (`@dnd-kit/core@^6`, `@dnd-kit/sortable@^10`, `@dnd-kit/utilities@^3`)
- Create: `studio/src/components/Kanban.tsx`
- Modify: `studio/src/styles/app.css` (`.kanban*`)

**Interfaces:**
- `Kanban<T extends {id:string}>(props: { columns: {id:string; label:string; footer?: ReactNode}[]; items: T[]; columnOf: (t:T)=>string; renderCard: (t:T, dragging:boolean)=>ReactNode; onMove: (id:string, toColumn:string, before?: T, after?: T) => Promise<boolean> | boolean; empty?: (columnId:string)=>ReactNode; label: string })`.
  - Estado otimista local: o cartão já aparece no destino.
  - Se `onMove` resolve `false` ou rejeita, volta à posição anterior.
- Sensores:
  - `PointerSensor` com `distance: 6` (mouse);
  - `TouchSensor` com `delay: 200, tolerance: 6`;
  - `KeyboardSensor` com `sortableKeyboardCoordinates`.
- `DragOverlay` com o cartão levemente elevado (`scale(1.02)`, sombra) e drop animation de 200 ms com `--ease-out`.
- `accessibility.announcements` em pt-BR ("Cartão X movido para Y").
- No celular as colunas rolam horizontalmente com `scroll-snap-type: x mandatory`. Cada coluna tem 85 % da largura.

- [ ] **Step 1:** `npm i @dnd-kit/core@^6 @dnd-kit/sortable@^10 @dnd-kit/utilities@^3`.
- [ ] **Step 2:** Implementar `Kanban`. Verificação de tipos: `npx tsc -b` limpo.
- [ ] **Step 3:** Commit `feat(ui): generic accessible kanban (mouse, touch, keyboard)`. O comportamento é testado pela Task 6 (Playwright), onde há dados reais.

### Task 6: Página Funil

**Files:**
- Create: `studio/src/workspaces/personal/Funnel.tsx`
- Modify: `studio/src/nav.ts` (item `{ id: 'funil', label: 'Funil', icon: Filter, mobile: true }` depois de Dashboard; o primeiro item `mobile` sai do rodapé do celular se passar de 5 — manter Dashboard, Funil, Vendas, Clientes, Projetos)
- Modify: `studio/src/App.tsx` (rota `funil`)
- Test: `$S/funnel-sb.cjs` (scratchpad, Playwright)

**Interfaces:**
- Consome:
  - `Kanban` (Task 5);
  - `BOARD_STAGES`, `STAGE_LABEL`, `funnelStats`, `daysInStage`, `positionBetween`, `closeLeadFlow` (Task 3);
  - `whatsappLink(text, phone)` de `proposal.ts`;
  - `SchemaNotice` (Task 2).
- **Cabeçalho**
  - PageHeader "Funil de vendas", com subtítulo "N leads · conversão X %". Sem leads, só "Nenhum lead ainda".
  - Ação "Novo lead".
  - Toggle "Mostrar perdidos (N)", que só aparece se N > 0. Ligado, mostra a lista de perdidos com o botão "Reabrir", que volta o lead para Prospecção.
- **Cartão**
  - Nome, empresa, valor (`money`), "há N dias nesta etapa".
  - Botão WhatsApp (só com telefone; `aria-label` "Chamar <nome> no WhatsApp").
  - Clique abre o editor.
  - O editor tem "Marcar como perdido" e "Excluir" (com `confirmDialog`).
- **Rodapé da coluna:** total em R$ da coluna.
- **Soltar em Fechado**
  - Abre `Modal` "Fechar negócio", com produto (select de `website_products` ativos; o valor vem do produto se o lead não tem valor) e valor (`MoneyInput`).
  - Confirmar chama `closeLeadFlow` com `create` e `update` do store, e o toast diz "Cliente e venda criados".
  - Cancelar faz `onMove` devolver `false` (o cartão volta).
  - Erro: toast com a mensagem do passo e `false`.
- Mover entre as outras colunas faz `update('leads', id, {stage, position, stage_changed_at})` (só muda `stage_changed_at` quando muda a etapa).
- Um lead já fechado mostra o selo "Cliente criado" com link para `#/personal/clientes?open=<customer_id>`. Arrastá-lo para fora de Fechado é permitido e não apaga cliente nem venda.
- Com a tabela ausente, a página inteira mostra só `<SchemaNotice phase={1}/>`.

- [ ] **Step 1: Escrever `funnel-sb.cjs`** (padrão de `proposal-sb.cjs`; seletores por `data-testid`):
  1. Abrir `#/personal/funil`. Vê o estado vazio e o botão "Novo lead".
  2. Criar o lead "Padaria Teste", telefone 11988887777, valor 1500. O cartão aparece em Prospecção.
  3. Arrastar (mouse) até "Contato WhatsApp". Recarregar a página e ele continua lá.
  4. Arrastar até Fechado e clicar Cancelar. O cartão volta para "Contato WhatsApp", e não existem cliente nem venda.
  5. Arrastar até Fechado e clicar Confirmar. O cartão fica em Fechado; Clientes mostra "Padaria Teste"; Vendas mostra 1 venda "fechada" de R$ 1.500,00.
  6. Criar o segundo lead com o mesmo telefone e fechar. Clientes continua com 1 cliente e Vendas tem 2.
  7. Teclado: focar o cartão, Espaço, seta direita, Espaço. A etapa muda.
  8. Viewport 390×844 com `hasTouch`: arrastar com toque segurando 300 ms move o cartão. Um swipe rápido rola as colunas sem mover nada.
  9. Nenhum erro no console.
- [ ] **Step 2:** Rodar com a build atual. Esperado: FAIL no passo 1 (rota inexistente).
- [ ] **Step 3:** Implementar `Funnel.tsx`, nav e rota.
- [ ] **Step 4:** Build de teste e `node funnel-sb.cjs` (e `PROXY=1`). Esperado: ALL PASSED.
- [ ] **Step 5:** Commit `feat(personal): lead funnel kanban; closing creates customer and sale`.

### Task 7: Miniaturas e formato da publicação

**Files:**
- Modify:
  - `studio/src/workspaces/madeireira/shared.tsx` (campo Formato no `PublicationForm`: Segmented Feed / Reels / Story / Carrossel; `draftFrom` com default `'feed'`);
  - `studio/src/workspaces/madeireira/Dashboard.tsx` (`WeekStrip`);
  - `studio/src/workspaces/madeireira/Calendar.tsx` (`.cal-marks` e `.day-item`).
- Create: `studio/src/workspaces/madeireira/PubThumb.tsx`
- Modify: `studio/src/styles/app.css`
- Test: `$S/thumbs-sb.cjs`

**Interfaces:**
- `pubFormat(p: Publication): PublicationFormat` = `p.format ?? 'feed'`. Fica em `PubThumb.tsx`.
- `FORMAT_LABEL` = Feed, Reels, Story, Carrossel.
- Variáveis CSS de cor por formato:
  - `--fmt-feed`, `--fmt-reels`, `--fmt-story`, `--fmt-carrossel`;
  - definidas nos dois temas;
  - contraste ≥ 3:1 contra o fundo do card (verificar com o validador da skill dataviz).
- `<PubThumb pub: Publication; size: number />`
  - Caixa fixa `size × size`, `border-radius` 8, `Thumb` com `loading="lazy"`.
  - Sem `media_path` ou com `onError`: quadrado com a inicial do título sobre a cor do formato.
  - Faixa de 3 px na base com a cor do formato.
- **WeekStrip:** cada `.week-pub` vira miniatura de 44 px + hora. O título fica no `title` / `aria-label` ("09:00 · Título · Reels").
- **Calendário mensal:** `.cal-marks` mostra até 3 miniaturas de 22 px (desktop) ou 16 px (celular), mais "+N". A lista do dia (`.day-item`) ganha miniatura de 40 px.

- [ ] **Step 1: Escrever `thumbs-sb.cjs`**
  1. Criar via Adicionar rápido uma publicação com imagem e uma sem imagem, ambas nesta semana.
  2. Dashboard: `.week-pub img` visível com `naturalWidth > 0` para a primeira; a segunda mostra `.pub-thumb-fallback` com a inicial.
  3. Calendário: a célula do dia tem 2 miniaturas.
  4. Editar a publicação, mudar Formato para Reels, salvar, recarregar: continua Reels e a faixa tem a cor de reels.
  5. CLS < 0.01 no Dashboard (PerformanceObserver `layout-shift`).
  6. Rodar também com o banco antigo (sem migration): salvar funciona e o Formato fica oculto.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar `PubThumb`, o formulário, `WeekStrip` e o Calendário. No formulário, o campo Formato fica oculto se `schema.missingColumns.marketing_publications` contém `format`.
- [ ] **Step 4:** Rodar `thumbs-sb` (normal e `PROXY=1`). Esperado: ALL PASSED.
- [ ] **Step 5:** Commit `feat(marketing): real post thumbnails in week strip and calendar; publication format`.

### Task 8: Verificação da fase e publicação

**Files:**
- Modify: `$S/runall.sh` (incluir `funnel-sb`, `thumbs-sb`)
- Output: `ideal-studio-arquivo-unico/index.html`, `app/`

- [ ] **Step 1:** `cd studio && npm test && npx tsc -b`. Esperado: tudo verde.
- [ ] **Step 2:** `bash $S/runall.sh`, com o banco com a migration aplicada, normal e `PROXY=1`. Esperado:
  - e2e 23/23, imp 13/13, quick 8/8, price 7/7, img 11/11;
  - motion, proposal, funnel e thumbs ALL PASSED.
- [ ] **Step 3: Banco antigo.** Reset sem a migration e rodar e2e, quick e thumbs passo 6. Esperado: passam, e o Funil mostra o SchemaNotice.
- [ ] **Step 4: Capturas.** `node tour.cjs fase1` em 1440 e em 390 (toque), com o Dashboard dos dois, o Funil e o Calendário. Olhar cada imagem: nada cortado, sem sobreposição, skeleton com o formato da página.
- [ ] **Step 5: Revisão.** Skills `requesting-code-review` e `review-animations` sobre o diff da fase; corrigir o que for real.
- [ ] **Step 6: Build de produção.** `npm run build && npm run build:single`. Esperado: o arquivo único contém o host real do Supabase (1 ocorrência) e `service_role` 0 vezes.
- [ ] **Step 7:** Commit `build: phase 1` e `git push -u origin claude/awesome-bohr-ng1kfl`.
- [ ] **Step 8: Publicação.**
  - `add_repo guilhermegc1451-hub/madeireira` com access `push`.
  - Copiar o arquivo único para `index.html` do repo, commit "Fase 1: funil de leads, miniaturas, count-up", push na branch padrão (o dono autorizou o caminho A).
- [ ] **Step 9: Entregar ao dono.**
  - Enviar `001-fase1.sql` com SendUserFile e o passo a passo (Supabase → SQL Editor → colar → Run).
  - Enviar o resumo da fase com as capturas.
