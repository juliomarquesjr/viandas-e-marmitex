## Bancos de dados: qual é qual

O sistema tem **um banco de produção**, com dados reais de clientes, vendas e fichas. Todos os outros são descartáveis.

| Banco | Onde fica | Quem usa | Dados | Pode alterar? |
|---|---|---|---|---|
| **PRODUÇÃO** | Neon, projeto **Viandas** (`young-snow-24157304`) | O site publicado (branch `main`) | **Reais** | **Não.** Só consultas de leitura |
| **Testes** | Neon, projeto **Viandas Testes** (`plain-sound-57002680`) | Links de teste da Vercel (Preview) | Fictícios | Sim |
| **Cloud** | `localhost:5432`, no ambiente cloud do Claude Code | Desenvolvimento e testes automáticos | Fictícios | Sim |
| **Local** | `localhost:5434`, no Docker | Desenvolvimento no computador | Fictícios | Sim |

Confira pelo **id do projeto**, não só pelo nome: os dois projetos do Neon têm nomes parecidos.

### O que nunca fazer na produção

- Rodar `prisma migrate dev`, `prisma migrate reset`, `prisma db push`, seeds ou testes.
- Colocar o endereço dela no `.env`, no ambiente cloud ou nas variáveis de Preview e Development da Vercel.
- Alterar dados à mão, pelo SQL Editor ou por ferramenta de IA. A conexão serve só para análise, com `SELECT`.
- Copiar dados reais para o banco de testes.

A única mudança permitida é aplicar uma migration já revisada, como descrito abaixo.

### Como cada ambiente encontra o seu banco

O endereço vem sempre da variável `DATABASE_URL`. Na Vercel (Settings → Environment Variables) ela tem duas entradas, e `NEXTAUTH_SECRET` segue a mesma divisão:

| Entrada | Aponta para |
|---|---|
| Production | Viandas (produção) |
| Preview e Development | Viandas Testes |

- A mudança de uma variável só vale para deploys novos. **Links de teste criados antes da separação (30/12/2026) continuam ligados à produção:** não os use.
- `BLOB_READ_WRITE_TOKEN` (fotos) e `ABLY_API_KEY` (tempo real) ainda são os mesmos em produção e nos links de teste. Neles, não envie nem apague fotos.
- As variáveis `EVOLUTION_*` **não devem existir em Preview**: com elas, o link de teste manda WhatsApp de verdade. Sem elas o sistema funciona, só com o WhatsApp desligado.
- Para confirmar o banco de um link de teste, veja o título do sistema: em Viandas Testes ele é "AMBIENTE DE TESTES".
- Endereços e senhas ficam só no Neon e na Vercel. Nunca neste repositório.

### Aplicar uma migration

O deploy da Vercel **não** aplica migrations. A ordem é:

1. **Cloud ou local:** `npx prisma migrate deploy` e testes.
2. **Viandas Testes:** aplique antes de usar o link de teste do PR.
3. **Produção:** feito pelo responsável pelo sistema, depois de ler o SQL e fazer um backup. Só `npx prisma migrate deploy`, nunca `migrate dev`.

Antes dos passos 2 e 3, confira o id do projeto no Neon e o servidor em `DATABASE_URL`.

### Proteções recomendadas no Neon

- Deixar a conexão de ferramentas de IA em modo somente leitura.
- Fazer backup antes de cada migration.
- Marcar a branch de produção como protegida, se o plano contratado permitir.
