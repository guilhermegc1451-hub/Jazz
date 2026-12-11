# IDEAL STUDIO — evolução em 4 fases (design)

Data: 2026-12-11 · Branch: `claude/awesome-bohr-ng1kfl` · App: `studio/` (React 19 + TS + Vite)

## 1. Por quê

O painel é a ferramenta de trabalho do dono e ele quer que ele cresça sem parar. Sucesso aqui é:

- **Menos passos no dia a dia.** O sistema faz sozinho o que hoje é manual: lead fechado vira cliente e venda, ideia arrastada vira publicação, legenda salva é reutilizada.
- **Mais capacidade sem mais bagunça.** Cada recurso aparece quando tem algo a dizer (estado vazio útil, aviso só quando há motivo). As configurações ficam num lugar só.
- **Nada novo quebra o que já funciona.** Cada fase sai com testes automáticos e as suítes antigas rodam de novo.

## 2. Regras fixas

- **Dados**
  - Nada de dados fictícios: tudo vem do Supabase. Sem dado, mostra um estado vazio que diz o próximo passo.
  - Nunca apagar, limpar ou recriar tabelas. Nunca mudar IDs, relacionamentos, autenticação, políticas de acesso nem a lógica de salvar e ler.
  - Banco: só **acréscimos** (tabelas novas e colunas novas opcionais), via migration idempotente com RLS no padrão existente (`can_access` / `can_write`).
  - Nenhuma chave privada no frontend. A chave publicável do Supabase é pública por design. Tokens do Instagram ficam em variáveis de ambiente da Vercel e são usados só em funções `api/`.
- **Interface**
  - Nada de botões decorativos: todo botão faz algo real.
  - Identidade mantida: Madeireira em bege/marrom, Pessoal em preto. Rotas e dados existentes ficam como estão.
- **Animação**
  - 150–400 ms, interrompível, só `transform` e `opacity`, com `prefers-reduced-motion` respeitado.
  - Sem layout shift: skeleton com o tamanho final enquanto o Supabase responde.
- **Celular:** responsivo e com cara de app nativo (alvos de toque ≥ 44 px, nada de hover preso, inputs ≥ 16 px).
- **Arquivos fora do escopo:** `/home/user/Jazz/index.html` (site público Jazzbit) não é tocado.

## 3. Entrega (caminho A — escolhido)

- **Publicação:** depois que cada fase passa nos testes, eu publico o `index.html` (arquivo único) e a pasta `api/` direto no repositório `guilhermegc1451-hub/madeireira`, de onde a Vercel publica madideal.vercel.app. Para isso o repositório precisa ser anexado com permissão de escrita. O dono pode pedir para parar quando quiser.
- **Banco:** cada fase que mexe no banco traz **um** arquivo `studio/supabase/migrations/NNN-<fase>.sql`, idempotente (`if not exists`, `add column if not exists`, policies recriadas com `drop policy if exists`). O dono cola no SQL Editor do Supabase.
- **Se a migration ainda não rodou:**
  - O app detecta a tabela ou coluna ausente, mostra um aviso único ("Falta rodar a atualização do banco da Fase N", com botão para copiar o SQL) e esconde só o recurso novo.
  - Nada do que já existe deixa de funcionar.
  - Para a coluna `format`, o app trata o valor ausente como `feed`.
- **Modo local** (IndexedDB, usado nos testes e sem login): versão do banco local incrementada para criar os stores novos.

## 4. Decisões técnicas transversais

| Tema | Decisão | Motivo |
|---|---|---|
| Arrastar e soltar | `@dnd-kit/core` + `@dnd-kit/sortable` | Mouse, toque e teclado. O HTML5 DnD atual do Planejamento não funciona no celular. |
| Gráficos | SVG feito à mão seguindo a skill **dataviz** | Leve, combina com os dois temas, sem dependência pesada. |
| PDF de orçamento | Página de impressão estilizada (marca JAZZBIT) + "Salvar como PDF" do navegador | Zero dependência, texto selecionável, funciona no celular. |
| Instagram | Função `api/instagram.js` na Vercel usando a Graph API, com o token em variável de ambiente | O token nunca vai para o navegador. |
| Status de site | Função `api/site-status.js` (HEAD/GET com timeout) | O navegador não consegue checar outro domínio por causa do CORS. |
| Configurações | Tabela `workspace_settings` (1 linha por área, `settings jsonb`) | Metas e limites sincronizados entre aparelhos, num só lugar (página Configurações). |
| Count-up | Hook `useCountUp(valor, {ms:600})`, só na primeira carga da sessão; números tabulares para não mudar a largura | Pedido da Fase 1, sem layout shift. |
| Skeletons | Componente `Skeleton` com a mesma caixa do conteúdo final, ligado ao estado de carregamento do store | Sem shift ao chegar o dado. |

## 5. Banco — acréscimos por fase

Toda tabela nova recebe `id uuid`, `workspace_id`, `created_at`, `updated_at`, trigger `touch_updated_at` e as 4 policies (`sel` / `ins` / `upd` / `del`) do loop existente.

**Fase 1**

- `marketing_publications.format text default 'feed'`, com check em `feed`, `reels`, `story` ou `carrossel`.
- `leads` (área Pessoal), com as colunas:
  - `name`, `company`, `phone`, `source`, `product_id`, `value` (centavos), `notes`;
  - `stage` (`prospeccao`, `whatsapp`, `proposta`, `fechado`, `perdido`);
  - `position` (ordem na coluna), `stage_changed_at`;
  - `customer_id`, `sale_id`, `closed_at`.

**Fase 2**

- `workspace_settings` (serve às duas áreas; chave única `workspace_id`).
- `marketing_seasonal_dates`: `name`, `month`, `day`, `notes`, `remind_days` (dias de antecedência). Vem vazia. Um botão "Adicionar datas sugeridas" grava as sugestões (Natal, Ano-novo, Início das obras em janeiro, Dia do Trabalhador…) **só quando o dono clica**. As datas são editáveis e removíveis.
- `marketing_snippets`: `kind` (`legenda` ou `hashtags`), `title`, `body`, `uses`.

**Fase 3**

- `maintenance_contracts`: `customer_id`, `product_id`, `description`, `monthly_amount`, `due_day`, `start_date`, `end_date`, `status` (`ativo`, `pausado`, `encerrado`), `notes`.
- `sales.due_date date null`: vencimento opcional. Sem vencimento, a venda não gera lembrete de atraso.
- `website_products.site_url text`, `website_products.domain_expires_at date null`.
- `projects.status_changed_at timestamptz`: base para "parado há X dias". Sem esse valor, usa `updated_at`.

## 6. Fases

### Fase 1 — prioridade máxima

1. **Miniaturas reais**
   - Na faixa "Esta semana" e no Calendário, cada publicação mostra a imagem (`media_path`) em vez do texto cortado.
   - Sem imagem, mostra um quadradinho com a inicial do título e a cor do tipo.
   - As miniaturas usam `loading="lazy"`, `decoding="async"` e caixa de tamanho fixo.
2. **Funil de leads** (nova página Pessoal → "Funil", rota `#/personal/funil`)
   - Kanban com 4 colunas: Prospecção → Contato WhatsApp → Proposta → Fechado. "Perdido" fica num filtro discreto, não é coluna.
   - Arrastar funciona com mouse, toque e teclado. Cada cartão mostra nome, valor, dias na etapa e um botão de WhatsApp (wa.me).
   - Soltar em **Fechado** abre uma confirmação curta (produto e valor já preenchidos) que:
     - (a) cria ou reaproveita o cliente pelo telefone ou nome;
     - (b) cria a venda com status `fechada`;
     - (c) grava `customer_id` / `sale_id` no lead.
   - Se a criação falhar, o cartão volta para a coluna anterior e o erro aparece. Nunca fica meio criado sem aviso.
   - Total por coluna e taxa de conversão (fechados ÷ total), calculados dos leads reais.
3. **Count-up e skeletons**
   - Os KPIs das duas áreas contam de 0 até o valor em ~600 ms na primeira carga. Com reduced-motion, o valor aparece direto.
   - Skeletons em todas as telas enquanto o Supabase responde.

### Fase 2 — Marketing

- **Animações**
  - Cards do Dashboard entram em sequência (atraso de 40–60 ms, `translateY(8px)` + fade).
  - A barra de Ideias cresce até a proporção real (já existe; ajustar ao timing novo).
  - Arrastar publicação entre dias no calendário semanal muda só a data e mantém a hora.
- **Aparência**
  - O bloco "Sem publicações planejadas" fica compacto. O espaço principal vira prévia de grade do Instagram: até 9 quadrados, as planejadas primeiro (marcadas) e depois as publicadas mais recentes.
  - Mini calendário com pontos coloridos por tipo (feed / reels / story) e legenda.
- **Funções**
  - **Meta semanal** configurável ("5 de 7 posts"), com barra de progresso e contador de semanas seguidas batendo a meta (sequência). Ambos são calculados das publicações reais.
  - **Datas sazonais** editáveis, cada uma com o botão "Criar ideia para esta data", que cria uma ideia com o prazo já preenchido. O aviso aparece quando a data está a `remind_days` de distância.
  - **Ideia → calendário:** arrastar uma ideia para um dia cria uma publicação planejada (título, formato e descrição copiados) e marca a ideia como `pronto`.
  - **Banco de legendas e hashtags**, com o botão "Inserir" no editor de publicação. Também ganha o botão **Duplicar publicação**.
  - **Relatórios do Instagram:** tela de conexão pronta (passo a passo: conta profissional, app da Meta, token na Vercel). Os números aparecem só quando `api/instagram` responde com dados reais; antes disso não aparece nenhum número.

### Fase 3 — Pessoal

- **Animações**
  - Valores em R$ animam ao trocar o período (seletor deslizante já existe).
  - Kanban de projetos (Novos → Aguard. info → Desenvolvimento → Revisão → Aprovação) com arrastar. Concluído e Entregue continuam acessíveis por filtro.
  - Check animado discreto ao marcar uma venda como paga.
- **Aparência**
  - Gráfico de faturamento mês a mês (dataviz): barras com os últimos 12 meses de pagamentos reais.
  - Anel de meta mensal de faturamento, com a meta configurável.
  - Checklist "Primeiros passos" enquanto não há dados. Cada item leva à tela certa e some quando é cumprido de verdade.
- **Funções**
  - **Orçamento em PDF** a partir da Tabela de Preços, reaproveitando a proposta em 3 etapas: escolhe a etapa e gera a página com a marca JAZZBIT para imprimir ou salvar.
  - **Contratos de manutenção** com a receita recorrente mensal (MRR) somada automaticamente dos contratos ativos.
  - **WhatsApp** (wa.me) em cada cliente, e lembrete de pagamento em atraso para vendas com `due_date` passado e saldo em aberto.
  - **Meus Sites:** status online/offline (via `api/site-status`) e aviso de vencimento do domínio (data digitada à mão; avisa 30 dias antes).

### Fase 4 — as duas áreas

- A troca de área vira um fade de ~300 ms, sem flash, no lugar da revelação circular atual.
- O sino ganha três avisos novos:
  - post agendado para daqui a 1 h;
  - pagamento em atraso;
  - projeto parado há X dias (X configurável em Configurações).
- Revisão final com remove-animations, interrupt-ui, fix-layout-shift, break-ui e mobile-native.

## 7. O que já existe (não refazer)

- Seletor de período com fundo deslizante.
- Barra de Ideias com crescimento.
- Sino de notificações, que já avisa de pagamento pendente, prazo de projeto, publicação atrasada ou de hoje e prazo de ideia.
- Proposta em 3 etapas na Tabela de Preços.

## 8. Testes e verificação por fase

- **Testes automáticos:** TDD nos utilitários puros (regras de funil, meta e sequência, MRR, atraso, datas sazonais, rótulos de tempo). Uma suíte Playwright nova por fase contra o Supabase falso local, com e sem proxy.
- **Regressão:** as suítes antigas rodam de novo (e2e, imp, quick, price, img, motion, proposal).
- **Verificação visual:** capturas em desktop (1440) e celular (390, toque), sem erros no console. Checagem de layout shift e de reduced-motion.
- **Build e segurança:** `tsc` limpo; build de produção conferido (contém o host real do Supabase e zero `service_role`).
- **Resumo:** cada fase termina com um resumo curto e só é declarada pronta depois disso.

## 9. Fora do escopo / riscos

- **Números do Instagram:** dependem de conta profissional e app da Meta. Sem isso, só a tela de conexão.
- **Status de site:** é checado quando a página abre e no botão "Checar agora"; não há monitoramento contínuo em segundo plano.
- **Lembretes:** só dentro do app (sino). Push e e-mail ficam fora.
- **Migration não rodada:** o recurso fica escondido com o aviso, como descrito na seção 3.
