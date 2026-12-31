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

A única mudança permitida é a migration já revisada que a publicação da `main` aplica, como descrito abaixo.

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

A Vercel aplica as migrations sozinha ao publicar (`scripts/deploy/vercel-build.mjs`):

| Branch | Banco que recebe as migrations |
|---|---|
| `main` | Viandas (produção) |
| `develop` | Viandas Testes |
| Qualquer outra | Nenhum |

A ordem de trabalho é:

1. **Cloud ou local:** `npx prisma migrate deploy` e testes.
2. **Merge na `develop`:** aplica em Viandas Testes e serve de ensaio. O link de teste de um PR ainda não tem as tabelas novas.
3. **Backup da produção**, feito pelo responsável no Neon. Voltar a versão do sistema não desfaz mudança no banco.
4. **Merge na `main`:** aplica na produção e publica. É o momento em que o banco real muda.

Proteções:

- O build vem primeiro. Se o código não compilar, o banco não é tocado.
- Se a migration falhar, o deploy para e a versão atual continua no ar.
- A `develop` só aplica em Viandas Testes, e a produção só é publicada pela `main`. Fora disso o deploy para.
- As migrations usam o endereço direto do Neon, obtido do próprio `DATABASE_URL` (sem o `-pooler`). Não há variável nova.
- A versão antiga segue no ar por alguns instantes com o banco já atualizado. Por isso, prefira migrations que só acrescentam.

#### Migration que apaga ou altera dados

O deploy para, em qualquer branch, se uma migration nova tiver `DROP`, `DELETE`, `UPDATE`, `TRUNCATE`, mudança de tipo, coluna obrigatória ou renomeação. Para liberar, o responsável lê o SQL e autoriza. Só então entra no `migration.sql` a linha:

```sql
-- APROVADO: quem, quando e por quê
```

A conferência é por palavras e serve de alerta. Não substitui a leitura do SQL.

#### Se a migration falhar

O Prisma recusa novas migrations até a falha ser resolvida, então os próximos deploys também param.

1. Leia o erro no log do deploy, na Vercel.
2. Veja no banco o que chegou a ser aplicado.
3. O responsável desfaz ou completa a mudança e registra o resultado com `npx prisma migrate resolve --rolled-back <nome>` ou `--applied <nome>`, conferindo antes o servidor em `DATABASE_URL`.
4. Corrija a migration e publique de novo.

Comando manual do Prisma: use o endereço **direto** do Neon, sem o `-pooler`. Pelo compartilhado, a trava que impede duas migrations ao mesmo tempo pode ficar presa depois que o comando termina.

É essa trava quando o log mostra `P1002` e `advisory lock`. Nenhuma migration foi aplicada e não há o que desfazer: espere o Neon encerrar a conexão ociosa e refaça o deploy.

### Proteções recomendadas no Neon

- Deixar a conexão de ferramentas de IA em modo somente leitura.
- Fazer backup antes de cada migration.
- Marcar a branch de produção como protegida, se o plano contratado permitir.
