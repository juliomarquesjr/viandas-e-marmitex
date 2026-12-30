# Viandas e Marmitex

Next.js 15, React 19, Prisma e PostgreSQL. Documentação em `docs/README.md`; ambientes em `docs/setup-dev.md`.

## Ambiente cloud (principal)

O script de configuração do ambiente instala as dependências, cria o banco `viandas` com dados de exemplo e gera o `.env`.
O Postgres não fica ligado entre sessões. Antes de usar o banco:

```bash
service postgresql start
```

## Cuidados

- Produção é o projeto Neon **Viandas** (`young-snow-24157304`): somente leitura. O de testes é **Viandas Testes** (`plain-sound-57002680`). Detalhes em `docs/bancos-de-dados.md`.
- Nunca rode migrations, seeds ou testes contra um banco que não seja `localhost`. Confira o `DATABASE_URL` antes.
- Os seeds e o `tsx` não leem o `.env`: `set -a; . ./.env; set +a; npm run seed:all`.
- `next build` com `NEXT_DIST_DIR` altera o `tsconfig.json`. Não faça commit dessa mudança.

## Verificação

```bash
npm test             # unitários, sem banco
npx tsc --noEmit
npm run test:api     # precisa do banco local; sobe o app na porta 3101
npm run build
```
