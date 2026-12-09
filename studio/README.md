# IDEAL STUDIO

Plataforma única com dois workspaces independentes:

- **Madeireira Ideal** — gestão de marketing: dashboard, publicações, Instagram Preview (perfil atual × planejado), Stories 9:16 com áreas seguras, calendário, biblioteca de mídia, planejamento (kanban) e relatórios de produção.
- **Pessoal · Jazzbit** — negócio de sites: dashboard, vendas com pagamentos parciais, clientes, catálogo de sites, tabela de preços, projetos, financeiro e histórico.

O site público da Jazzbit (`/index.html` na raiz do repositório) não foi alterado. O estúdio é compilado em `/app/` e pode ser servido pelo mesmo host estático (ex.: `https://seudominio/app/`).

## Rodar e compilar

```bash
cd studio
npm install
npm run dev      # desenvolvimento
npm run build    # typecheck + build para ../app
```

## Armazenamento

| Modo | Quando | Onde ficam os dados |
| --- | --- | --- |
| Local | sem variáveis de ambiente | IndexedDB do navegador (registros e imagens) |
| Supabase | `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` definidos | PostgreSQL + Storage, com login e RLS |

Para ativar o Supabase:

1. Crie um projeto no Supabase e execute `supabase/schema.sql` no SQL Editor.
2. Copie `.env.example` para `.env` e preencha URL e **anon key** (nunca a `service_role`).
3. `npm run build`. No primeiro login, os dois workspaces do usuário são criados automaticamente.

Use **Configurações → Exportar backup** no modo local e **Importar backup** depois de conectar o Supabase para levar os dados. Cada backup pertence a um único workspace e não pode ser importado no outro.

## Regras de negócio

- Valores em centavos (inteiros) e exibidos em BRL.
- Faturamento = soma de **pagamentos confirmados** (tabela `payments`). Valores pendentes ficam separados; vendas em negociação não contam.
- Uma venda guarda o nome do site e o valor no momento da venda: mudar o catálogo não altera vendas antigas.
- Nenhum preço vem pré-cadastrado; “Criar modelos básicos” cria apenas os nomes, com preço a definir.
- O Instagram Preview nunca altera publicações: a ordem planejada e as imagens de simulação ficam no perfil de preview.
- Relatórios mostram apenas produção registrada — nenhuma métrica de engajamento é estimada.

## Segurança (Supabase)

- RLS em todas as tabelas: só membros do workspace acessam seus registros, e tabelas de marketing só aceitam workspaces `madeireira` (e as de negócio, `personal`).
- Triggers impedem que uma venda, pagamento ou projeto aponte para registros de outro workspace.
- Bucket `media` privado, uma pasta por workspace, URLs assinadas com validade de 1 hora.
