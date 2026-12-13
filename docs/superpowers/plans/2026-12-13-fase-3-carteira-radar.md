# Fase 3 (nova) — Carteira, Vendas hoje, Radar e Ajustes · Plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trazer para a área Pessoal do Ideal Studio a carteira, as vendas de hoje, o Radar de prospecção e os ajustes do
app "JAZZBIT System" do usuário, gravando tudo no Supabase.

**Architecture:**
- Regras puras em `src/lib/` com vitest: `wallet.ts`, `radar.ts`, `jazz-settings.ts`.
- Componentes de gráfico em SVG próprio em `src/components/charts.tsx`.
- Páginas React em `src/workspaces/personal/`: `Wallet.tsx` (seções do Dashboard), `Today.tsx` e `Radar.tsx`, com o mapa
  em `RadarMap.tsx` carregado por `import()`.
- Migração `002-fase3.sql` só acrescenta. O mecanismo `OPTIONAL` esconde o que depende dela enquanto não for rodada.

**Tech Stack:** React 19, TS, Vite 8, vitest, lucide-react, sonner, Supabase, Leaflet 1.9 (novo, npm).

**Spec:** `docs/superpowers/specs/2026-12-13-jazzbit-carteira-radar-design.md`

## Global Constraints

- Português do Brasil em toda a interface. Dinheiro em centavos. Nunca chave secreta no frontend.
- Proibido:
  - apagar, limpar ou recriar dados;
  - mudar IDs, relações, login ou RLS existentes;
  - mexer em `/home/user/Jazz/index.html`.
- Nenhuma funcionalidade atual some. O Dashboard mantém projetos por prioridade, resumo financeiro e mais vendidos.
- Animações:
  - 150–400 ms, só transform e opacity, `--ease-out`;
  - interrompíveis e estáticas com `prefers-reduced-motion`.
- Sem salto de layout: `tabular-nums` nos números, altura fixa nos gráficos e skeleton no carregamento.
- Celular: toque ≥ 44 px e inputs com font-size 16 px.
- Cores: só as variáveis do tema Pessoal. Nada de vermelho ou da marca Code Makers.
- Hosts externos, chamados só pelo navegador do usuário:
  - `nominatim.openstreetmap.org`;
  - `overpass-api.de`, com fallback `overpass.kumi.systems`;
  - `{a,b,c,d}.basemaps.cartocdn.com`.
- Commits terminam com:
  - `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  - `Claude-Session: https://claude.ai/code/session_01PR7ZQUjf5V8RTgSCzFFRdz`

## Review Focus

1. **Overpass fora do ar ou lento (429/504/timeout).**
   - Esperado: tenta o espelho; se falhar, mostra o toast "O servidor de mapas está ocupado. Tente de novo em alguns segundos." e o botão volta ao normal.
   - Teste: Task 8, passo e2e "overpass 504".
2. **Telefone em formatos estranhos** ("(11) 98888-7777; 11 3333-4444", "+351 912…", vazio).
   - Esperado: o link usa o primeiro número no formato certo do país; sem número, o botão WhatsApp não aparece.
   - Teste: Task 3 `normPhone`.
3. **Banco sem a migração 002.**
   - Esperado: carteira e Vendas hoje funcionam (só usam tabelas antigas).
   - Radar mostra o aviso para copiar o SQL, mas a busca funciona sem salvar.
   - Ajustes usam os padrões e avisam que não dá para salvar.
   - Funil sem os campos novos.
   - Teste: Task 9, suíte OLD.
4. **Mesma empresa mandada duas vezes para o Funil**, inclusive depois de recarregar a busca salva.
   - Esperado: "No Funil ✓", sem duplicar.
   - Teste: Task 8 `alreadyInFunnel` + e2e.
5. **Cotação vazia ou zero nos Ajustes.**
   - Esperado: o campo recusa (≤ 0 é inválido) e a conversão nunca divide por zero (usa o padrão).
   - Teste: Task 3 `readSettings`.

---

### Task 1: Migração 002, tipos e detecção da fase 3

**Files:**
- Create: `studio/supabase/migrations/002-fase3.sql`
- Modify:
  - `studio/supabase/schema.sql` (bloco igual antes de "-- Make the API see the new tables…");
  - `studio/src/lib/types.ts`, `studio/src/lib/schema.ts`, `studio/src/lib/store.tsx` (EMPTY/NOUN);
  - `studio/src/lib/backend/local.ts` (DB_VERSION 3, stores novos);
  - `studio/src/lib/validation.ts`, `studio/src/components/SchemaNotice.tsx`.
- Test: `studio/src/lib/schema.test.ts`

**Interfaces:**
- Produces:
  - `Lead` ganha `city: string`, `next_contact: string | null` e `osm_ref: string`.
  - `WorkspaceSettings extends BaseRow { data: Record<string, unknown> }`, tabela `'workspace_settings'`.
  - `ProspectSearch extends BaseRow { label: string; country: string; segment: string; results: Prospect[] }`, tabela `'prospect_searches'`.
    - `Prospect` vem da Task 7; declarar o tipo em `types.ts` e reexportar em `radar.ts`.
  - `WORKSPACE_TABLES.personal` += `'workspace_settings', 'prospect_searches'`.
  - `WORKSPACE_TABLES.madeireira` += `'workspace_settings'`.
  - `OPTIONAL` com `phase: 1 | 3`.

- [ ] **Step 1:** Testes em `schema.test.ts`:
  - `it('002 está dentro do schema.sql')`: o texto de `002-fase3.sql` aparece inteiro em `schema.sql`.
  - `it('pendingPhases aponta a fase 3')`: `pendingPhases({missingTables:['prospect_searches'],missingColumns:{leads:['next_contact']}})` → `[3]`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Escrever o SQL do spec, seção "Migração 002".
  - Mesmo padrão do bloco da Fase 1: create if not exists, índice ws, drop/create triggers e policies.
  - `workspace_settings` com `unique (workspace_id)` e policies `can_access(workspace_id, null)` / `can_write(workspace_id, null)`.
  - `prospect_searches` com `'personal'`.
  - As duas tabelas entram no realtime.
  - Termina com `select 'IDEAL STUDIO: Fase 3 aplicada com sucesso'`.
  - Copiar no `schema.sql`.
  - Tipos, `OPTIONAL`, `EMPTY`, `NOUN`, LocalBackend (v3).
  - validation: `prospect_searches.label` obrigatório.
  - SchemaNotice:
    - o título usa a fase pendente ("Falta rodar a atualização do banco da Fase 3");
    - "Copiar SQL" copia o arquivo da menor fase pendente; com as duas pendentes, copia 001 seguido de 002.
- [ ] **Step 4:** `npm test` e `npx tsc -b` → PASS.
- [ ] **Step 5:** Commit `feat(db): phase 3 migration (lead city/next contact/osm ref, workspace settings, saved prospect searches)`.

### Task 2: Regras da carteira e de Vendas hoje (`wallet.ts`)

**Files:**
- Create: `studio/src/lib/wallet.ts`, `studio/src/lib/wallet.test.ts`

**Interfaces:**
- Consumes: `summarize`/`paidBySale` (`finance.ts`), `isoDate`, `addDays` (`format.ts`).
- Produces:
  - `type Period = 1 | 7 | 30 | 90 | 180 | 365`.
  - `PERIODS: { days: Period; label: string }[]` = Hoje, 7 dias, 1 mês, 3 meses, 6 meses, 1 ano.
  - `periodRange(days: Period, now: Date): { from: string; to: string; prevFrom: string; prevTo: string }`.
  - `profitIn(payments, sales, expenses, from, to): { revenue: number; profit: number; count: number }`.
    - `revenue` = pagamentos com `paid_at` no intervalo, fora as vendas canceladas;
    - `profit` = revenue − despesas do intervalo;
    - `count` = vendas fechadas (OWED_STATUSES) com `sale_date` no intervalo.
  - `periodSeries(days, now, payments, sales, expenses): { labels: string[]; revenue: number[]; profit: number[] }`.
    - ≤ 31 dias: um ponto por dia, rótulo `d/m`;
    - Hoje: rótulos `['00h','Agora']`, `[0, valor]`;
    - mais de 31 dias: um ponto por mês, `Math.round(days/30)` meses, rótulo `MONTHS_SHORT` com maiúscula.
  - `lastMonthsProfit(n, now, …): { label: string; value: number; current: boolean }[]`.
  - `pctChange(a: number, b: number): number` → `b ? Math.round((a-b)/Math.abs(b)*100) : (a ? 100 : 0)`.
  - `todaySales(sales, now): { total: number; count: number; yTotal: number; today: Sale[]; hourly: number[]; yHourly: number[] }`.
    - Conta vendas com `sale_date` = hoje (ontem), fora `cancelada` e `negociacao`.
    - `hourly` é acumulado por hora do `created_at` local, cortado na hora atual; `yHourly` tem as 24 horas.
  - `summaryText(label, r, deps): string`, com as linhas do app original:
    - `JAZZBIT · Resumo (…)`;
    - Vendas, Receita, Lucro, Ticket médio, Serviço mais vendido, Leads em aberto.

- [ ] **Step 1:** Testes com dados fixos (`now = new Date(2026, 11, 13, 15, 30)`):
  - `pctChange(150,100)===50`, `pctChange(0,0)===0`, `pctChange(5,0)===100`, `pctChange(-50,100)===-150`.
  - `periodRange(7, now).from === '2026-12-07'` e `prevFrom === '2026-11-30'`.
  - `profitIn`: pagamento de 10000 em 12/12, despesa de 3000 em 12/12 e pagamento de venda cancelada ignorado → `{revenue:10000, profit:7000}`.
  - `periodSeries(180, …)`: rótulos `['Jul','Ago','Set','Out','Nov','Dez']`.
  - `periodSeries(1, …)`: labels `['00h','Agora']`.
  - `todaySales`:
    - venda de 50000 criada às 10:xx de hoje → `hourly[10]===50000`, `hourly[15]===50000`, `hourly.length===16`;
    - venda cancelada de hoje fica fora.
  - `lastMonthsProfit(6, …)`: o último item tem `current:true`.
- [ ] **Step 2:** `npx vitest run src/lib/wallet.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(personal): wallet and today's-sales rules`.

### Task 3: Ajustes Jazzbit (`jazz-settings.ts`) e seção em Configurações

**Files:**
- Create: `studio/src/lib/jazz-settings.ts`, `studio/src/lib/jazz-settings.test.ts`
- Modify: `studio/src/pages/Settings.tsx`

**Interfaces:**
- Produces:
  - `interface JazzSettings { usd: number; eur: number; approach: string; monthGoal: number }`.
    - Padrões:
      - usd 5.4;
      - eur 5.9;
      - monthGoal 0;
      - approach: o texto do app original, trocando "Guilherme" por `{nome}`. O valor de `{nome}` é o nome do usuário logado.
  - `readSettings(rows: WorkspaceSettings[]): JazzSettings`: junta com os padrões e troca cotação ≤ 0 ou não numérica pelo padrão.
  - `type Currency = 'BRL' | 'USD' | 'EUR'`.
  - `convert(cents, cur, s): number` e `fmtCurrency(cents, cur, s): string`.
    - Locale pt-BR para BRL, en-US para USD, de-DE para EUR.
  - `normPhone(phone: string, country: 'br' | 'us' | 'pt'): string`: mesma regra do app original, testada.
  - `approachText(tpl, { empresa, cidade, nome }): string`.
    - Vazio vira "sua empresa" e "sua cidade".
  - `approachLink(phone, country, text): string | null`.
    - Retorna `https://wa.me/<num>?text=…`, ou `null` sem número válido (< 10 dígitos).
  - `useJazzSettings(): { settings: JazzSettings; save(patch: Partial<JazzSettings>): Promise<boolean>; canSave: boolean }`.
    - Lê `data.workspace_settings[0]`;
    - cria a linha se não existir, senão faz `update` de `data` com merge;
    - `canSave = false` quando a tabela está faltando.

- [ ] **Step 1:** Testes:
  - `normPhone('(11) 98888-7777; 11 3333-4444','br')==='5511988887777'`.
  - `normPhone('011 98888-7777','br')==='5511988887777'`.
  - `normPhone('5511988887777','br')==='5511988887777'`.
  - `normPhone('+351 912 345 678','pt')==='351912345678'`.
  - `normPhone('912345678','pt')==='351912345678'`.
  - `normPhone('(407) 555-0100','us')==='14075550100'`.
  - `approachLink('', 'br', 'x')===null`.
  - `readSettings([{data:{usd:0, eur:'abc'}}]).usd===5.4` e `.eur===5.9`.
  - `convert(54000,'USD',s)===10000`.
  - `approachText('Oi {empresa} de {cidade}', {empresa:'',cidade:'Mogi',nome:'G'})==='Oi sua empresa de Mogi'`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implementar.
  - Seção "Jazzbit" em Settings, só quando `ws==='personal'`, com os campos:
    - Cotação do dólar e Cotação do euro (decimais com vírgula; ≤ 0 mostra o erro "Informe um valor maior que zero.");
    - Meta de faturamento do mês (MoneyInput);
    - Mensagem de abordagem (textarea com a dica "use {empresa}, {cidade} e {nome}").
  - Botão "Salvar ajustes". Com `!canSave`, os campos aparecem desabilitados com o SchemaNotice da fase 3.
- [ ] **Step 4:** PASS e tsc limpo.
- [ ] **Step 5:** Commit `feat(personal): Jazzbit settings saved in the database`.

### Task 4: Gráficos (`charts.tsx`)

**Files:**
- Create: `studio/src/components/charts.tsx`
- Modify: `studio/src/styles/app.css`

Antes de desenhar, usar a skill **dataviz**.

**Interfaces:**
- Produces:
  - `LineChart({ labels: string[]; series: { name: string; data: number[]; tone: 'primary' | 'muted'; dashed?: boolean; fill?: boolean }[]; format: (v:number)=>string; height?: number; ariaLabel: string })`.
    - SVG com largura vinda de um ResizeObserver e altura fixa (padrão 220).
    - Grade de 4 linhas e eixo à direita com valores compactos.
    - No máximo 6 rótulos no eixo X e um ponto no último valor.
    - Ao tocar ou passar o mouse: linha-guia e balão "rótulo · Lucro R$ x · Receita R$ y".
    - Teclado: ←/→ movem o ponto, com `role="img"` e uma tabela sr-only com os dados.
    - Entrada: o traço aparece por `clip-path`/opacity em 300 ms, só na primeira vez.
  - `MonthBars({ items: { label: string; value: number; current: boolean }[]; format; height?: number })`.
    - Barras crescem com `transform: scaleY` (origem embaixo), escalonadas de 40 ms, cada uma com o valor compacto em cima.
    - A barra do mês atual fica em destaque.
    - Valor zero mostra um traço de 3 px, nunca vazio.

- [ ] **Step 1:** Implementar, conferindo com `npx tsc -b`. Componente visual: a verificação é o e2e da Task 5.
- [ ] **Step 2:** Commit `feat(ui): line chart and month bars`.

### Task 5: Carteira no Dashboard Pessoal

**Files:**
- Create: `studio/src/workspaces/personal/Wallet.tsx`
- Modify: `studio/src/workspaces/personal/Dashboard.tsx`, `studio/src/styles/app.css`
- Test (e2e): `scratchpad/sb/wallet-sb.cjs`

**Interfaces:**
- Consumes: Tasks 2, 3 e 4. `CountUp`, `CopyButton`, `SaleForm`, `CustomerForm` (de `shared.tsx`/`Customers.tsx`).
  Se `CustomerForm` não for exportável, exportar o formulário de cliente que já existe.
- Produces: `WalletSection()`, renderizada logo abaixo do `PageHeader` do PDashboard e antes do `toolbar`.
  O resto do Dashboard fica igual.

Conteúdo, nesta ordem:
1. Cartão (`.wallet`, com dois cartões falsos atrás via pseudo-elementos):
   - "JAZZBIT" e o chip;
   - "Lucro estimado" com CountUp, pílula `↗ +N% no mês`/`↘ N% no mês` e "Receita R$ x".
2. Dois botões: "Cliente" (abre o formulário de cliente) e "Venda" (abre o SaleForm).
3. "Para chamar hoje":
   - só aparece se houver lead com `next_contact <= hoje` e etapa diferente de fechado e perdido;
   - cada linha mostra nome, cidade, "Hoje" ou "Atrasado N dias" e links para `#/personal/funil?open=id` e para o WhatsApp.
4. Cartão "Lucro no período":
   - valor grande e pílula de variação contra o período anterior;
   - chips de períodos (`role="radiogroup"`);
   - botão "Gerar resumo do período" (copia o `summaryText` e mostra o toast "Resumo copiado"; se falhar, abre um Modal com textarea);
   - LineChart lucro (primary, fill) × receita (muted, dashed);
   - "Ticket médio";
   - seletor BRL/USD/EUR, que vale para a carteira inteira e fica guardado no estado da sessão;
   - legenda.
   - Ao trocar o período, os valores R$ animam do valor antigo para o novo (CountUp com `from`).
5. "Lucro por mês": total dos 6 meses e MonthBars.
6. Cartão de chamada:
   - "Sua próxima venda começa agora.";
   - "N empresas esperando seu próximo movimento." (leads em aberto);
   - botões "Abrir o Radar" (link) e "Registrar cliente".

Estados:
- Carregando: o PageSkeleton do Dashboard ganha um bloco da carteira com a mesma altura.
- Sem vendas: tudo em R$ 0,00, com o vazio "Nenhuma venda registrada · Registrar primeira venda".

- [ ] **Step 1:** Escrever `wallet-sb.cjs`, que falha:
  - com o banco vazio, mostra "R$ 0,00" e "Registrar primeira venda";
  - depois cria uma venda de R$ 500 com pagamento hoje e uma despesa de R$ 100. Esperado:
    - Lucro estimado R$ 400,00;
    - período "7 dias" tem lucro R$ 400,00;
    - USD com cotação 5,40 mostra "$74.07";
    - "Gerar resumo" copia um texto que contém "Lucro: R$ 400,00";
    - um lead com próximo contato ontem aparece em "Para chamar hoje" com "Atrasado 1 dia";
    - as seções antigas ("Projetos por prioridade", "Resumo financeiro") continuam presentes;
    - largura 390 sem rolagem horizontal.
- [ ] **Step 2:** Rodar `run1.sh wallet` → FAIL.
- [ ] **Step 3:** Implementar. Antes, usar **emil:animate** e **emil:choreograph** para a entrada escalonada dos blocos (40 ms, 300 ms).
- [ ] **Step 4:** `run1.sh wallet` normal e com `PROXY=1` → PASS. Tirar print desktop e 390 px e olhar.
- [ ] **Step 5:** Commit `feat(personal): wallet on the dashboard`.

### Task 6: Página "Vendas hoje"

**Files:**
- Create: `studio/src/workspaces/personal/Today.tsx`
- Modify:
  - `studio/src/App.tsx` (rota `hoje: Today`);
  - `studio/src/nav.ts`: Pessoal ganha `{ id:'hoje', label:'Vendas hoje', icon: Activity }` depois de Vendas e `{ id:'radar', label:'Radar', icon: Radar, mobile:true }` depois de Funil; Projetos perde `mobile`;
  - `studio/src/components/Skeleton.tsx`, `studio/src/styles/app.css`.
- Test (e2e): `scratchpad/sb/today-sb.cjs`

**Interfaces:**
- Consumes: `todaySales`, `pctChange`, `fmtCurrency`, LineChart, CountUp, SaleForm.

Conteúdo:
- Eyebrow "SALA DE RECEITA · {nome}".
- Título "Vendas hoje".
- Relógio `dd/mm/aaaa · hh:mm:ss GMT-03`:
  - atualizado por `setInterval` de 1 s num `<time>` com `aria-live="off"`;
  - largura fixa (`tabular-nums`).
- Cartão hero "VALOR VENDIDO REGISTRADO": valor gigante, "+N% vs. ontem · N vendas".
- "Tendência de vendas": LineChart hoje (primary, fill) × ontem (muted, dashed), rótulos `0h…23h`.
- Lista "Vendas de hoje" com o botão "+ Venda". Linha clicável vai para `vendas?open=id`.
- Vazio: "Nenhuma venda hoje · Registrar venda".

- [ ] **Step 1:** `today-sb.cjs`, que falha:
  - venda de hoje de R$ 300 e venda de ontem de R$ 150 → "R$ 300,00" e "+100% vs. ontem";
  - o relógio muda depois de 1,2 s;
  - a barra de baixo no celular mostra Dashboard, Funil, Radar, Vendas e Mais;
  - `#/personal/projetos` continua abrindo.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** PASS normal e PROXY, com prints.
- [ ] **Step 5:** Commit `feat(personal): today's sales room`.

### Task 7: Regras do Radar (`radar.ts`)

**Files:**
- Create: `studio/src/lib/radar.ts`, `studio/src/lib/radar.test.ts`

**Interfaces:**
- Produces:
  - `interface Prospect { osm: string; name: string; cat: string; phone: string; addr: string; city: string; site: boolean; insta: boolean; hours: boolean; lat: number | null; lng: number | null; score: number }`.
  - `SEGMENTS: Record<string, { label: string; filters: string[] }>`: as 12 chaves e os filtros do app original, copiados.
  - `QUALS = [{id:'nosite',label:'Sem site',hint:…},{id:'phone',label:'Sem site + telefone',hint:…},{id:'all',label:'Todas',hint:…}]`, com os textos do original.
  - `type Area = { kind:'circle'; lat:number; lng:number; r:number } | { kind:'bbox'; s:number; w:number; n:number; e:number }`.
  - `buildQuery(areas: Area[], segment: string): string`.
    - Retorna `[out:json][timeout:30];(…);out center tags 400;`;
    - circle vira `(around:r,lat,lng)` e bbox vira `(s,w,n,e)`, sempre com 5 casas decimais.
  - `parseElements(json: { elements: OsmElement[] }, opts: { keyword: string; fallbackCity: string }): Prospect[]`.
    - Tira os repetidos por `type/id` e filtra pela palavra (sem acento, sem diferença de maiúsculas).
    - Usa `center` quando não houver lat.
    - Ordena por score, maior primeiro, e depois por nome.
  - `scoreOf(tags)`: base 35; +35 sem site; +20 com telefone; +5 com endereço; +5 com horário; no máximo 100.
  - `filterByQual(list, qual)`, `alreadyInFunnel(leads, osm): boolean` e `CATEGORY_LABEL` (copiado).
  - `OVERPASS_ENDPOINTS = ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter']`.
  - `fetchProspects(query, fetchFn = fetch): Promise<OsmJson>`.
    - Tenta cada endpoint com timeout de 35 s (AbortController);
    - lança `Error('busy')` se todos falharem.
  - `geocode(q, country, fetchFn = fetch): Promise<{ bbox: [number,number,number,number]; label: string } | null>`.

- [ ] **Step 1:** Testes:
  - `buildQuery([{kind:'circle',lat:-23.5,lng:-46.6,r:1500}],'pet')` contém `nwr["shop"="pet"]["name"](around:1500,-23.50000,-46.60000);` e `nwr["amenity"="veterinary"]["name"](around:…`.
  - `parseElements`:
    - dois elementos com o mesmo `node/1` → 1 resultado;
    - elemento sem lat e com `center` → lat do center;
    - a palavra "pizza" acha "Pizzaria Bella" e "PIZZA&CIA", mas não "Padaria Sol".
  - `scoreOf({})===70`, `scoreOf({website:'x',phone:'1'})===55` e `scoreOf({phone:'1','addr:street':'R',opening_hours:'x'})===100`.
  - `filterByQual`: 'phone' tira os que têm site e os que não têm telefone.
  - `fetchProspects` com um fetch falso: o 1º responde 504 e o 2º 200 → resolve.
    Com os dois em 504 → rejeita `busy`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(personal): Radar prospecting rules`.

### Task 8: Página do Radar

**Files:**
- Create: `studio/src/workspaces/personal/Radar.tsx`, `studio/src/workspaces/personal/RadarMap.tsx`
- Modify:
  - `studio/package.json` (`leaflet@^1.9.4`, `@types/leaflet` dev);
  - `studio/src/App.tsx` (rota `radar`);
  - `studio/src/styles/app.css`.
- Test (e2e): `scratchpad/sb/radar-sb.cjs`. Com `page.route`, simular os hosts:
  - os tiles do CARTO (PNG 1×1);
  - o nominatim;
  - o overpass.

**Interfaces:**
- Consumes:
  - Task 7;
  - `useJazzSettings`, `approachText`, `approachLink`;
  - `positionBetween`, `BOARD_STAGES` (`leads.ts`);
  - `store.create('leads'|'prospect_searches')` e `store.remove('prospect_searches')`.
- Produces: `RadarMap` com a API imperativa via ref `{ fitBbox(b), fitPoints(pts), getBbox(): Area, getZoom(): number, clearPins(): void }`.
  Props: `{ mode: 'nav'|'mark'; pins: Area[]; onPin(a); results: Prospect[]; showResults: boolean }`.
  - Carregado com `lazy(() => import('./RadarMap'))`, junto com `import 'leaflet/dist/leaflet.css'` dentro dele.
  - Usa `L.circleMarker` (sem as imagens de ícone do Leaflet).

Tela, de cima para baixo:
1. Hero "JAZZBIT / PROSPECÇÃO · Radar." com o texto "Encontre empresas sem site perto de você e chame no WhatsApp."
2. "01 Defina o alvo": campos com ícone (Segmento select, Palavra no nome, País select, Localidade + botão "Ir"; Enter também busca).
3. "02 Qualificação": chips e a dica.
4. "03 Território": o mapa (altura 420 desktop / 60svh celular) com controles flutuantes:
   - modos Navegar, Marcar área e Ocultar/Mostrar;
   - botão "Limpar";
   - texto "N áreas marcadas (raio de 1,5 km cada)" ou "Sem áreas marcadas: a busca usa o pedaço do mapa que está na tela.".
5. Botão "Mapear oportunidades".
   - Ocupado: "Mapeando a região…", `aria-busy` e 3 skeletons nos resultados.
   - Sem pinos e com zoom < 12: toast "Aproxime mais o mapa ou marque uma área".
6. Hero "Oportunidades capturadas" com Mapeadas, Alta aderência e Sem website (CountUp).
7. Resultados: os 150 primeiros do filtro. Cartão com nome, categoria, endereço, nota, etiquetas e botões:
   - "WhatsApp" (só com `approachLink` ≠ null);
   - "Maps";
   - "Mandar para o Funil" → cria o lead do spec com `position` no fim de 'prospeccao' e `source:'Radar'`.
     Depois vira "No Funil ✓" (disabled), com o toast "Mandado para o Funil".
   - Vazio inicial: "O radar está pronto." Com filtro vazio: "Nenhuma empresa nesse filtro".
8. "Buscas salvas" com contador.
   - Depois de cada busca bem-sucedida, cria `prospect_searches` com o label `"{segmento} · {localidade ou 'Área do mapa'}"`.
   - Se passar de 20, remove as mais antigas.
   - Tocar numa busca carrega os resultados, enquadra o mapa e rola até os resultados.
   - Sem a tabela, a seção mostra o SchemaNotice da fase 3 e a busca funciona sem salvar.
   - Sem a tabela `leads`, o botão do Funil fica escondido.

Antes de implementar, usar **emil:gestures** e **emil:mobile-native** para o mapa no celular:
- `touch-action` do mapa;
- o mapa não pode prender a rolagem da página (`scrollWheelZoom:false` no desktop; no toque, o arraste padrão do Leaflet);
- os resultados não podem saltar.

- [ ] **Step 1:** `radar-sb.cjs`, que falha:
  - buscar "Mogi" → o mapa enquadra (nominatim mockado);
  - marcar área (clique) → "1 área marcada";
  - Mapear (overpass mockado com 3 empresas: uma com site, uma sem site com telefone, uma sem site e sem telefone) →
    - Mapeadas 3, Sem website 2;
    - em "Sem site", 2 cartões;
    - em "Sem site + telefone", 1 cartão.
  - O link WhatsApp contém `wa.me/55` e o nome da empresa codificado.
  - "Mandar para o Funil" → o Funil tem o lead em Prospecção com a cidade. Repetir na busca salva mostra "No Funil ✓".
  - Recarregar → "Buscas salvas 1" → tocar mostra os 3 de novo.
  - Overpass 504 nos dois → o toast de servidor ocupado aparece e o botão volta.
  - Largura 390 → sem rolagem horizontal.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** PASS normal e PROXY, com prints desktop e celular.
- [ ] **Step 5:** Commit `feat(personal): Radar prospecting page with map`.

### Task 9: Funil com cidade, próximo contato, `?open=` e mensagem pronta; verificação final

**Files:**
- Modify: `studio/src/workspaces/personal/Funnel.tsx`, `studio/src/styles/app.css`
- Test (e2e): estender `scratchpad/sb/funnel-sb.cjs` e rodar `runall.sh` (OLD incluído)

**Interfaces:**
- Consumes: `useOpenParam` (`hooks.ts`), `approachText`/`approachLink`, `schema.missingColumns.leads`.

- [ ] **Step 1:** Passos novos em `funnel-sb`, que falham:
  - o formulário tem "Cidade" e "Próximo contato" e grava os dois;
  - `#/personal/funil?open=<id>` abre o lead;
  - o card mostra "Chamar hoje" quando o próximo contato é hoje ou já passou;
  - o link WhatsApp do card usa a mensagem de abordagem com a empresa.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implementar.
  - Os campos novos ficam escondidos se a coluna estiver faltando.
- [ ] **Step 4:** Verificação final:
  - `npm test` e `npx tsc -b`;
  - `runall.sh`: todas as suítes, normal e PROXY;
  - OLD: e2e, quick, thumbs, kpi, wallet e today, todas passando sem a 002;
  - revisão com **emil:remove-animations**, **emil:interrupt-ui**, **emil:fix-layout-shift**, **emil:break-ui** (nomes longos, valores enormes, 0 itens) e **emil:mobile-native** nas telas novas;
  - `npm run build` e `npm run build:single`;
  - no arquivo único: host real 1, `service_role` 0, `localhost:54321` 0.
- [ ] **Step 5:** Commits `feat(personal): lead city, next contact and approach message` e `build: phase 3`.
  - Push do branch.
  - Publicar no repositório madeireira (`main`) com uma mensagem em português.
  - Mandar `002-fase3.sql` ao usuário com o passo a passo.
