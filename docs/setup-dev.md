## Setup de Desenvolvimento

### Ambientes
- **Cloud (principal)**: o ambiente do projeto no Claude Code. O script de configuração dele instala as dependências, cria o banco com dados de exemplo e gera o `.env`. A cada sessão, ligue o banco com `service postgresql start`.
- **Local**: o seu computador, com o Postgres do Docker Compose. Os passos estão abaixo.

Os dois usam bancos próprios, separados da produção. Veja [qual banco é qual](./bancos-de-dados.md).

### Pré-requisitos do ambiente local
- Node 22 (a mesma versão da imagem Docker)
- Docker com Docker Compose
- Só para o app desktop: Rust (`rustup default stable`) e, no Windows, Visual Studio Build Tools (Desktop development with C++)

### Passos
1. Copie `.env.example` para `.env` e preencha `NEXTAUTH_SECRET` (`openssl rand -hex 32`).
2. Suba só o Postgres (porta 5434): `docker compose -p viandas up -d postgres`. O `-p viandas` mantém o mesmo banco mesmo que a pasta tenha outro nome.
3. Instale dependências: `npm install`.
4. Confira que o `DATABASE_URL` aponta para `localhost` e carregue o `.env` no terminal (os seeds não leem o arquivo): `set -a; . ./.env; set +a`.
5. Aplique as migrations: `npx prisma migrate deploy`.
6. Se quiser dados de exemplo: `npm run seed:all`.
7. Rode a aplicação: `npm run dev`.

### Setup Desktop (Tauri + Next local)
1. Gere o build standalone do Next: `npm run desktop:next:build`.
2. Prepare os recursos para o bundle desktop: `npm run desktop:prepare`.
3. Execute em modo dev desktop: `npm run desktop:dev`.
4. Para gerar instalador: `npm run desktop:build:installer`.

Observação: o runtime desktop desta versão usa servidor Next local e requer Node.js instalado na máquina que executa o app.

### Variáveis de Ambiente
A lista comentada está em [`.env.example`](../.env.example).
