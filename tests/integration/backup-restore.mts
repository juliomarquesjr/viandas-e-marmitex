// Ida e volta do backup. Só precisa do banco LOCAL (sem servidor):
//   QA_DATABASE_URL="$DATABASE_URL" npx tsx tests/integration/backup-restore.mts
// Cria um banco separado (qa_backup_*), testa nele e o apaga no fim: o banco "viandas" não é tocado.
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { generateBackupContent } from '../../lib/backup/generate';
import { restoreBackup } from '../../lib/backup/restore';

const DB = process.env.QA_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5434/viandas';
const host = new URL(DB).hostname;
if (host !== 'localhost' && host !== '127.0.0.1') throw new Error('Este teste só roda contra o banco LOCAL.');

const name = `qa_backup_${Date.now()}`;
const url = new URL(DB);
url.pathname = `/${name}`;
let failed = 0;
const check = (n: string, ok: boolean, x = '') => { console.log(`${ok ? '  ok ' : ' FALHOU'}  ${n}${x ? '  → ' + x : ''}`); if (!ok) failed++; };

const root = new pg.Client({ connectionString: DB });
await root.connect();
await root.query(`CREATE DATABASE "${name}" TEMPLATE template0`);
const c = new pg.Client({ connectionString: url.toString() });

const strip = (sql: string) => sql.replace(/^-- Dump date.*$/m, '');
const structure = async () => JSON.stringify([
  (await c.query(`SELECT table_name, column_name, data_type, udt_name, datetime_precision, is_nullable, column_default FROM information_schema.columns WHERE table_schema='public' AND table_name NOT LIKE '\\_%' ORDER BY 1, 2`)).rows,
  (await c.query(`SELECT indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY 1`)).rows,
  (await c.query(`SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY 1`)).rows,
]);

try {
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], { env: { ...process.env, DATABASE_URL: url.toString() }, stdio: 'ignore' });
  await c.connect();
  await c.query(`
    INSERT INTO "OrderWindow"(id,name,weekdays,"startMinute","endMinute","updatedAt") VALUES ('w1','Almoço','{1,2}',600,700,now()), ('w2','Jantar','{0}',1000,1100,now());
    INSERT INTO "Customer"(id,name,phone,address,"updatedAt") VALUES ('c1',E'D''Ávila; teste\\\\','1','{"a":"x;\\"y''z"}',now());
    INSERT INTO "User"(id,name,email,password,"facialDescriptor","updatedAt") VALUES ('u1','A','a@a','x','[0.1,-0.25]',now());
    INSERT INTO "Product"(id,name,"updatedAt") VALUES ('p1','P',now());
    INSERT INTO "Order"(id,"customerId","totalCents","paymentMethod","createdAt","updatedAt") SELECT 'o'||g,'c1',g,'pix','2026-12-01 02:30:00.123',now() FROM generate_series(1,1203) g;
    INSERT INTO "OrderItem"(id,"orderId","productId","weightKg") VALUES ('i1','o1','p1',0.355);
    INSERT INTO "MessageTemplate"(id,"typeKey",channel,body,"updatedAt") VALUES ('m','t','whatsapp',E'Olá\\n\\n-- fim; ''ok''\\n',now());`);

  const before = strip(await generateBackupContent(c));
  const structureBefore = await structure();

  await c.query(`DELETE FROM "OrderItem"; UPDATE "Order" SET "totalCents"=0; DELETE FROM "OrderWindow"`);
  await restoreBackup(c, before);
  const after = strip(await generateBackupContent(c));
  const [linesBefore, linesAfter] = [before.split('\n'), after.split('\n')];
  const at = linesBefore.findIndex((line, i) => line !== linesAfter[i]);
  check('restaurar devolve exatamente os mesmos dados', after === before, at < 0 ? '' : `linha ${at + 1}: ${linesBefore[at]} | ${linesAfter[at]}`);
  check('a estrutura (colunas, índices, chaves) volta igual', (await structure()) === structureBefore);

  // Falha no último comando, depois de apagar e recriar tudo
  let error = '';
  await c.query(`UPDATE "Order" SET "totalCents"=7 WHERE id='o1'`);
  const changed = strip(await generateBackupContent(c));
  try { await restoreBackup(c, `${before}\nINSERT INTO "NaoExiste" VALUES ('1');`); } catch (e) { error = (e as Error).message; }
  check('erro no meio desfaz tudo', error !== '' && strip(await generateBackupContent(c)) === changed, error);

  error = '';
  try { await restoreBackup(c, `DROP TABLE "Order" CASCADE; COMMIT; DROP TABLE "X";`); } catch (e) { error = (e as Error).message; }
  check('COMMIT dentro do arquivo é recusado', /não permitido/.test(error) && strip(await generateBackupContent(c)) === changed);

  // Arquivo no formato antigo: tipo "ARRAY" e lista em JSON
  const legacy = before.replace('"weekdays" integer[]', '"weekdays" ARRAY').replace("'{1,2}'", "'[1,2]'").replace("'{0}'", "'[0]'");
  check('o arquivo antigo simulado é diferente do novo', legacy !== before && legacy.includes('"weekdays" ARRAY') && legacy.includes("'[1,2]'"));
  await restoreBackup(c, legacy);
  check('backup antigo (com o defeito) também restaura', strip(await generateBackupContent(c)) === before);
} finally {
  await c.end().catch(() => {});
  await root.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  await root.end();
}
console.log(failed ? `\n${failed} falha(s)` : '\nTudo certo');
process.exit(failed ? 1 : 0);
