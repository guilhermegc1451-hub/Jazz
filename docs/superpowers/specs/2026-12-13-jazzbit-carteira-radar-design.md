# Jazzbit no Ideal Studio — Carteira, Vendas hoje, Radar e Ajustes (nova Fase 3)

Data: 2026-12-13 · Aprovado pelo usuário ("Pode") na conversa.

## Intenção e porquê

O usuário fez um app próprio, o "JAZZBIT System": um arquivo HTML que salva só no navegador do celular. Ele quer
trazer boa parte desse app para a área **Pessoal** do Ideal Studio. A regra é funcionar de verdade (banco Supabase),
ficar bonito e não quebrar nada. As telas da Code Makers que ele mandou mostram **como deve funcionar e qual é o nível
de acabamento**. As cores delas **não** entram: fica o preto da Jazzbit.

O objetivo, na leitura do Claude (o usuário não corrigiu), é ter o caminho inteiro num lugar só:
achar uma empresa sem site → chamar no WhatsApp → negociar no Funil → fechar → ver o dinheiro.

## Objetivos

1. **Minha carteira (Dashboard Pessoal)**
   - Entra no topo do painel atual e não substitui nada que já existe.
   - Cartão preto estilo cartão de crédito (com cartões empilhados atrás):
     - "Lucro estimado", com a variação contra o mês anterior;
     - "Receita".
   - Botões Cliente e Venda.
   - Lista "Para chamar hoje": leads com próximo contato até hoje.
   - Cartão "Lucro no período":
     - períodos Hoje, 7 dias, 1 mês, 3 meses, 6 meses e 1 ano;
     - moeda BRL, USD ou EUR;
     - gráfico de linha lucro × receita, com dica ao tocar;
     - ticket médio;
     - "Gerar resumo do período", que copia um texto.
   - "Lucro por mês": barras dos últimos 6 meses.
   - Cartão "Sua próxima venda começa agora" com o número de leads em aberto e os botões "Abrir o Radar" e "Registrar cliente".
2. **Vendas hoje** (página nova, `#/personal/hoje`)
   - "Sala de receita · {nome}", relógio ao vivo com fuso, valor vendido hoje grande e animado.
   - Comparação "% vs. ontem" e número de vendas.
   - Gráfico acumulado por hora, hoje × ontem.
   - Lista das vendas de hoje.
3. **Radar** (página nova, `#/personal/radar`), para prospecção de empresas sem site
   - 01 Defina o alvo: segmento, palavra no nome (opcional), país (Brasil, EUA, Portugal) e localidade com busca.
   - 02 Qualificação: Sem site / Sem site + telefone / Todas.
   - 03 Território:
     - mapa escuro com Navegar, Marcar área (círculos de 1,5 km) e Ocultar/Mostrar resultados;
     - botão "Limpar" e o texto do território.
   - Botão "Mapear oportunidades".
   - "Oportunidades capturadas": Mapeadas, Alta aderência (nota ≥ 80) e Sem website.
   - Cartão de cada empresa:
     - nome, categoria, endereço e nota de 0 a 100;
     - etiquetas tem/sem site, telefone e Instagram;
     - botões **WhatsApp** (mensagem pronta), **Google Maps** e **Mandar para o Funil** ("No Funil ✓" quando já foi).
   - "Buscas salvas": as 20 últimas, salvas no banco. Tocar numa delas reabre os resultados no mapa.
4. **Funil**: o lead ganha os campos "Cidade" e "Próximo contato". O botão de WhatsApp do card passa a usar a mensagem
   de abordagem dos Ajustes ({empresa}, {cidade}).
5. **Ajustes** (seção nova "Jazzbit" em Configurações, só na área Pessoal), salvos no banco:
   - cotação do dólar (padrão 5,40) e do euro (padrão 5,90);
   - mensagem de abordagem do WhatsApp com {empresa} e {cidade};
   - meta de faturamento do mês (já prevista na Fase 3 antiga; aqui só o campo, o anel vem depois).

## Não-objetivos

- Backup manual e restauração: o banco já guarda tudo.
- Tabela de serviços repetida: a Tabela de Preços já existe.
- Importar o backup do arquivo antigo: o usuário não respondeu se tem dados reais lá. Se tiver, vira um pedido novo.
- "Créditos" como os da Code Makers: o OpenStreetMap é gratuito e não tem saldo.
- As outras partes da Fase 3 antiga:
  - PDF de orçamento, contratos de manutenção e MRR;
  - status online/offline de Meus Sites;
  - kanban de projetos e o check animado.
  - Continuam na lista para depois.

## Anti-objetivos (seria fracasso mesmo funcionando)

- Apagar ou esconder algo que o painel já faz:
  - projetos por prioridade, resumo financeiro e mais vendidos continuam no Dashboard;
  - as rotas continuam as mesmas.
- Números inventados. Sem vendas, mostrar zero com o vazio útil ("Registrar primeira venda").
- Copiar a marca da Code Makers: logo, mascote, vermelho, textos.
- Qualquer chave secreta no frontend. Os serviços de mapa usados são públicos e sem chave.
- O painel ficar mais lento para quem não abre o Radar. O mapa só carrega na página do Radar.

## Restrições

- Valem as regras do PHASE_7:
  - não apagar, limpar ou recriar o banco;
  - não mudar IDs, relações, login ou permissões;
  - não mexer em `/home/user/Jazz/index.html`.
- Tabelas e colunas novas entram por migração idempotente com RLS (`002-fase3.sql`), copiada em `schema.sql`.
- Sem a migração rodada, o app continua funcionando e esconde só o que depende dela (o mesmo mecanismo do `OPTIONAL`).
- Animações:
  - 150–400 ms, só transform e opacity, interrompíveis, com prefers-reduced-motion;
  - nenhum salto de layout: skeleton enquanto carrega e números com `tabular-nums`.
- Celular primeiro: alvos de toque ≥ 44 px e inputs de 16 px (sem zoom no iPhone).
- Os hosts públicos são chamados pelo navegador do usuário, nunca por servidor nosso:
  - `nominatim.openstreetmap.org` (buscar cidade);
  - `overpass-api.de` (empresas; se falhar, tenta `overpass.kumi.systems`);
  - `basemaps.cartocdn.com` (mapa escuro).
- Leaflet entra como dependência npm, carregada só na rota do Radar (`import()` dinâmico).

## Abordagens consideradas

1. **Colar o HTML do usuário dentro do painel** (iframe ou página solta). É rápido, mas os dados continuam no
   localStorage, separados do Supabase, e ficaria duplicado com Clientes, Vendas e Preços. Descartada: não "funciona de verdade".
2. **Substituir o Dashboard pelo do arquivo.** Perderia projetos por prioridade, resumo financeiro e mais vendidos.
   Descartada pela regra "não remover funcionalidades".
3. **Juntar (escolhida).** Refazer as partes novas como páginas React do painel, lendo e gravando nas tabelas que já
   existem (vendas, pagamentos, despesas, leads, clientes). Tabelas novas só para o que não existe: ajustes e buscas salvas.

## Decisões de dados

- **Lucro**: recebido no período (pagamentos) menos despesas do Financeiro no período. **Receita** é o recebido.
  É o mesmo "Resultado estimado" que o painel já mostra, então os números batem. O arquivo antigo usava "custo por venda".
  Aqui as despesas já cumprem esse papel, e não se cria coluna nova (decisão do Claude).
- **Variação do cartão**: lucro do mês atual contra o mês anterior.
- **Vendas hoje**:
  - "valor vendido" é a soma de `amount` das vendas com `sale_date` = hoje, sem as canceladas e as em negociação;
  - a venda só tem data, sem hora, então o gráfico por hora usa `created_at`, a hora em que foi registrada (decisão do Claude).
- **Moeda**: a conversão é só de exibição (valor em reais ÷ cotação dos Ajustes). Nada é gravado convertido.
- **Para chamar hoje**: leads com `next_contact <= hoje` e etapa diferente de fechado e perdido. Tocar abre o lead no Funil.
- **Radar → Funil**: cria um lead com estes valores:

  | Campo | Valor |
  |---|---|
  | `name` | nome da empresa |
  | `company` | nome da empresa |
  | `phone` | telefone |
  | `city` | cidade |
  | `source` | 'Radar' |
  | `osm_ref` | 'node/123' |
  | `notes` | "Endereço: …" |
  | `stage` | 'prospeccao' |

  Se já houver lead com o mesmo `osm_ref`, não cria de novo.

## Migração `002-fase3.sql` (só acrescenta)

- `leads`:
  - `add column if not exists city text not null default ''`;
  - `next_contact date`;
  - `osm_ref text not null default ''`.
- `workspace_settings`:
  - id uuid, workspace_id (unique), `data jsonb not null default '{}'`, created_at, updated_at;
  - triggers touch e same_ws;
  - RLS com can_access e can_write pela área do workspace (ws `personal` aqui; a Fase 2 reaproveita para Marketing).
- `prospect_searches`:
  - id, workspace_id, `label text`, `country text`, `segment text`;
  - `results jsonb not null default '[]'`, created_at;
  - RLS personal;
  - o app guarda no máximo 20 e apaga as mais antigas. Só apaga buscas antigas, nunca dados de cliente.
- Entra no realtime. `notify pgrst`. Mensagem "IDEAL STUDIO: Fase 3 aplicada com sucesso".
- O `OPTIONAL` ganha `phase: 3` para as três colunas e as duas tabelas. O aviso "Copiar SQL" passa a mostrar a fase pendente.

## Navegação

- A barra de baixo no celular (Pessoal) fica: Dashboard, Funil, **Radar**, Vendas + Mais. Projetos vai para o "Mais"
  (decisão do Claude: segue o app do usuário, em que o Radar fica na barra).
- O menu lateral ganha "Vendas hoje" (depois de Vendas) e "Radar" (depois de Funil).

## Visual (referência Code Makers, cores Jazzbit)

- Cabeçalhos com um "eyebrow" em versalete espaçado ("SALA DE RECEITA · NOME") e título grande e apertado.
- Cartões grandes de cantos bem arredondados (24–28 px), números enormes e pílulas de variação.
- Passos numerados "01 / 02 / 03" com linha. Campos com ícone num quadrado à esquerda.
- O mapa ocupa a largura com controles flutuantes: busca no topo, zoom à direita e modos embaixo.
- Paleta: as variáveis do tema Pessoal que já existem (preto, cinzas e branco como destaque). Sem vermelho.

## Testes

- vitest para as regras puras:
  - séries do período e por mês;
  - lucro e variação;
  - acumulado por hora;
  - nota da empresa;
  - normalização de telefone e montagem do link do WhatsApp;
  - montagem da consulta Overpass;
  - conversão de moeda.
- Playwright (harness falso do Supabase) com as respostas do OpenStreetMap simuladas, porque a rede do ambiente
  não alcança esses hosts:
  - carteira;
  - Vendas hoje;
  - Radar (buscar, marcar, mapear, mandar para o Funil, busca salva);
  - Ajustes;
  - banco sem a migração 002.
  - Desktop e celular, com reduced motion.

## O que fica para quem constrói

Os nomes de componentes, a divisão em arquivos e o desenho exato do gráfico (SVG próprio, sem biblioteca) seguem o padrão do código atual.

## Decisões tomadas na revisão do desenho (Claude)

- `workspace_settings` usa `can_access(workspace_id, null)` e `can_write(workspace_id, null)`. Assim serve para as duas
  áreas, e cada workspace só vê a sua linha.
- O Funil passa a aceitar `#/personal/funil?open=<id>` para abrir um lead, como Vendas e Clientes já fazem.
  "Para chamar hoje" usa esse link.
- O filtro de datas do Dashboard continua valendo para as seções antigas. A carteira tem os seus próprios
  períodos (Hoje…1 ano), iguais aos do app do usuário.
- O resumo do período é copiado com o botão "Copiar" que já existe no painel. Se não der para copiar, ele aparece num modal para copiar à mão.
