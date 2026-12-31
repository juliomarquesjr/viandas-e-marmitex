// Regras da publicação automática de migrations (docs/bancos-de-dados.md). Sem banco nem rede: testadas em
// tests/deploy-migrations.test.ts.

// Servidor do projeto "Viandas Testes" no Neon. Só identifica o banco, não dá acesso a ele.
export const TEST_DB_ENDPOINT = 'ep-square-cell-bm8xe9yz';

// Até esta, as migrations já estavam nos bancos quando a conferência começou.
export const LAST_UNCHECKED_MIGRATION = '20261231000500_add_user_profile';

const RISKY_SQL = [
  [/\bDROP\s+(?!NOT\s+NULL|DEFAULT|INDEX|IDENTITY)/i, 'apaga uma estrutura (DROP)'],
  [/\bTRUNCATE\b/i, 'esvazia uma tabela (TRUNCATE)'],
  [/\bDELETE\s+FROM\b/i, 'apaga registros (DELETE)'],
  [/\bUPDATE\s+(ONLY\s+)?["\w.]+\s+(AS\s+)?("?\w+"?\s+)?SET\b/i, 'altera registros (UPDATE)'],
  [/\bDO\s+UPDATE\b/i, 'altera registros (ON CONFLICT DO UPDATE)'],
  [/\bALTER\s+(COLUMN\s+)?["\w]+\s+(SET\s+DATA\s+)?TYPE\b/i, 'muda o tipo de uma coluna'],
  [/\bSET\s+NOT\s+NULL\b/i, 'torna uma coluna obrigatória'],
  [/\bRENAME\b/i, 'renomeia uma estrutura que a versão no ar ainda usa'],
];

const APPROVAL = /^--[ \t]*APROVADO:[ \t]*\S+/m;

/** O que a migration apaga ou altera. Vazio quando ela só acrescenta. */
export function risksIn(sql) {
  // Tira os comentários e mantém os textos entre aspas, onde "--" não é comentário
  const code = sql.replace(/'(?:[^']|'')*'|--.*|\/\*[\s\S]*?\*\//g, (part) => (part.startsWith("'") ? part : ' '));
  return RISKY_SQL.filter(([pattern]) => pattern.test(code)).map(([, reason]) => reason);
}

/** Migrations novas que apagam ou alteram dados sem a linha "-- APROVADO: ...". */
export function unapprovedMigrations(migrations) {
  return migrations
    .filter(({ name, sql }) => name > LAST_UNCHECKED_MIGRATION && !APPROVAL.test(sql))
    .map(({ name, sql }) => ({ name, risks: risksIn(sql) }))
    .filter(({ risks }) => risks.length > 0);
}

/** Endereço direto do Neon: o Prisma não recomenda migrations pela conexão compartilhada ("-pooler"). */
export function directUrl(databaseUrl) {
  const url = new URL(databaseUrl);
  url.hostname = url.hostname.replace(/-pooler(?=\.)/, '');
  // O banco pode estar suspenso e levar alguns segundos para acordar
  if (!url.searchParams.has('connect_timeout')) url.searchParams.set('connect_timeout', '30');
  return url.toString();
}

/** Decide se este deploy aplica migrations. Lança erro quando não é seguro publicar. */
export function planFor({ VERCEL_ENV, VERCEL_GIT_COMMIT_REF: branch, DATABASE_URL }) {
  if (!VERCEL_ENV) throw new Error('VERCEL_ENV não veio da Vercel: não dá para saber qual é o banco.');

  const production = VERCEL_ENV === 'production';
  if (production && branch !== 'main') {
    throw new Error(`A produção só é publicada pela branch main (veio "${branch}").`);
  }
  if (!production && branch !== 'develop') {
    return { migrate: false, reason: `a branch "${branch}" não altera banco` };
  }
  if (!DATABASE_URL) throw new Error('DATABASE_URL não está definida neste ambiente da Vercel.');

  const url = directUrl(DATABASE_URL);
  const isTestDb = new URL(url).hostname.split('.')[0] === TEST_DB_ENDPOINT;
  if (production && isTestDb) throw new Error('A produção está apontando para o banco de testes.');
  if (!production && !isTestDb) throw new Error('A develop não está apontando para o banco de testes.');
  return { migrate: true, target: production ? 'PRODUÇÃO' : 'Viandas Testes', url };
}
