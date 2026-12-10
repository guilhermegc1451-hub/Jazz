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

O build publicado usa o projeto Supabase definido em `.env.production` (URL + chave *publishable*, pública por design). Para usar outro projeto, troque esses valores ou crie um `.env` (nunca coloque a chave `service_role`/secret).

Para preparar o Supabase:

1. **SQL Editor → New query**: cole todo o `supabase/schema.sql` e clique em **Run**. Pode ser executado de novo sem perder dados.
2. **Authentication → Sign In / Providers → Email**: desligue **Confirm email** e salve. O envio de e-mails padrão do Supabase só entrega para membros do projeto, então o convidado não conseguiria confirmar.
3. Abra o app: a **primeira conta criada vira a proprietária** dos dois workspaces.
4. **Configurações → Pessoas com acesso → Convidar pessoa**: escolha nível (Administrador/Editor) e workspaces. O app gera um código de 8 caracteres (vale 7 dias, uso único) que a pessoa usa em “Recebi um código de convite”.

Contas criadas sem convite válido não veem nada. Tudo que uma pessoa faz aparece na tela das outras em tempo real (Supabase Realtime), com atualização ao voltar para a aba como reserva.

Dados salvos no navegador pela versão local aparecem em **Configurações → Dados salvos neste navegador → Enviar para o Supabase** (mesmo navegador). Também dá para usar **Exportar backup** / **Importar backup**; cada backup pertence a um único workspace.

## Regras de negócio

- Valores em centavos (inteiros) e exibidos em BRL.
- Faturamento = soma de **pagamentos confirmados** (tabela `payments`). Valores pendentes ficam separados; vendas em negociação não contam.
- Uma venda guarda o nome do site e o valor no momento da venda: mudar o catálogo não altera vendas antigas.
- Nenhum preço vem pré-cadastrado; “Criar modelos básicos” cria apenas os nomes, com preço a definir.
- O Instagram Preview nunca altera publicações: a ordem planejada e as imagens de simulação ficam no perfil de preview.
- Relatórios mostram apenas produção registrada — nenhuma métrica de engajamento é estimada.

## Segurança (Supabase)

- RLS em todas as tabelas: só membros do workspace acessam seus registros, e tabelas de marketing só aceitam workspaces `madeireira` (e as de negócio, `personal`).
- Níveis: Proprietário (tudo; não pode ser removido nem rebaixado), Administrador (edita e convida apenas nos workspaces que tem), Editor (edita, não gerencia pessoas).
- Convites guardam só o hash do código; a gestão de pessoas passa por funções `security definer` que conferem o nível de quem chama.
- Triggers impedem que uma venda, pagamento ou projeto aponte para registros de outro workspace.
- Bucket `media` privado, uma pasta por workspace, URLs assinadas com validade de 1 hora.
