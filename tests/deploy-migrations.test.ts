import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { directUrl, planFor, risksIn, TEST_DB_ENDPOINT, unapprovedMigrations } from '../scripts/deploy/migration-rules.mjs';

const TEST_DB = `postgresql://u:p@${TEST_DB_ENDPOINT}-pooler.c-18.us-east-1.aws.neon.tech/neondb?sslmode=require`;
const OTHER_DB = 'postgresql://u:p@ep-outro-banco-123-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require';
const plan = (env: string | undefined, branch: string, url?: string) =>
  planFor({ VERCEL_ENV: env, VERCEL_GIT_COMMIT_REF: branch, DATABASE_URL: url });

describe('onde as migrations rodam', () => {
  it('main vai para a produção e develop para o banco de testes, pelo endereço direto', () => {
    const main = plan('production', 'main', OTHER_DB);
    assert.equal(main.target, 'PRODUÇÃO');
    assert.ok(!main.url?.includes('-pooler'));
    assert.equal(plan('preview', 'develop', TEST_DB).target, 'Viandas Testes');
  });
  it('outras branches não tocam em banco nenhum', () => {
    assert.equal(plan('preview', 'claude/x', TEST_DB).migrate, false);
    assert.equal(plan('preview', 'main', OTHER_DB).migrate, false);
  });
  it('para quando o banco ou a branch não são os esperados', () => {
    assert.throws(() => plan('preview', 'develop', OTHER_DB), /banco de testes/);
    assert.throws(() => plan('production', 'main', TEST_DB), /banco de testes/);
    assert.throws(() => plan('production', 'develop', OTHER_DB), /branch main/);
    assert.throws(() => plan('production', 'main'), /DATABASE_URL/);
    assert.throws(() => plan(undefined, 'main', OTHER_DB), /VERCEL_ENV/);
  });
  it('mantém usuário, senha e opções do endereço', () => {
    assert.equal(
      directUrl('postgresql://u:p%40x@ep-a-1-pooler.us-east-1.aws.neon.tech/db?sslmode=require'),
      'postgresql://u:p%40x@ep-a-1.us-east-1.aws.neon.tech/db?sslmode=require&connect_timeout=30',
    );
  });
});

describe('migrations que apagam ou alteram dados', () => {
  it('reconhece as perigosas', () => {
    for (const sql of [
      'DROP TABLE "Sale";',
      'ALTER TABLE "Sale" DROP COLUMN "total";',
      'TRUNCATE "Sale";',
      'DELETE FROM "Sale";',
      'UPDATE "Sale" SET "total" = 0;',
      'UPDATE "public"."Sale" AS s SET total = 0;',
      'INSERT INTO "X" VALUES (1) ON CONFLICT ("id") DO UPDATE SET a = 1;',
      'ALTER TABLE "Sale" ALTER COLUMN "total" TYPE INTEGER;',
      'ALTER TABLE "Sale" ALTER COLUMN "total" SET DATA TYPE INTEGER;',
      'ALTER TABLE "Sale" ALTER COLUMN "total" SET NOT NULL;',
      'ALTER TABLE "Sale" RENAME COLUMN "total" TO "valor";',
      "INSERT INTO \"X\" VALUES ('--'); DROP TABLE \"Sale\";",
    ]) assert.ok(risksIn(sql).length > 0, sql);
  });
  it('deixa passar as que só acrescentam', () => {
    for (const sql of [
      'CREATE TABLE "X" ("id" TEXT NOT NULL, "type" TEXT);',
      'ALTER TABLE "X" ADD COLUMN "type" TEXT NOT NULL DEFAULT \'a\';',
      'ALTER TABLE "X" ALTER COLUMN "y" DROP NOT NULL;',
      'ALTER TABLE "X" ADD CONSTRAINT "fk" FOREIGN KEY ("a") REFERENCES "Y"("id") ON DELETE SET NULL ON UPDATE CASCADE;',
      'INSERT INTO "X" VALUES (1) ON CONFLICT ("id") DO NOTHING;',
      '-- DROP TABLE antigo\n/* DELETE FROM "X" */\nCREATE INDEX "i" ON "X"("a");',
    ]) assert.deepEqual(risksIn(sql), [], sql);
  });
  it('só passam com a linha de aprovação, e as antigas não são cobradas', () => {
    const name = '20270115000000_x';
    const sql = 'DROP TABLE "X";';
    assert.equal(unapprovedMigrations([{ name, sql }])[0]?.name, name);
    assert.equal(unapprovedMigrations([{ name, sql: `-- APROVADO:\n${sql}` }]).length, 1);
    assert.deepEqual(unapprovedMigrations([{ name, sql: `-- APROVADO: Julio em 15/01/2027, tabela sem uso\n${sql}` }]), []);
    assert.deepEqual(unapprovedMigrations([{ name: '20250101000000_x', sql }]), []);
  });
});
