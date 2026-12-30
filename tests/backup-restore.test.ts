import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitSqlCommands } from '../lib/backup/restore';

test('ponto e vírgula, "--", linha em branco e aspas dentro do texto não separam nem somem', () => {
  const text = "Olá, D''Ávila;\n\n-- assinatura\nfim";
  assert.deepEqual(splitSqlCommands(`-- comentário\nINSERT INTO "T" VALUES\n('${text}');\n\nDROP TABLE "X";\n`), [
    `INSERT INTO "T" VALUES\n('${text}')`,
    'DROP TABLE "X"',
  ]);
});

test('arquivo cortado no meio é recusado', () => {
  assert.throws(() => splitSqlCommands(`INSERT INTO "T" VALUES ('abc`), /incompleto/);
  assert.throws(() => splitSqlCommands('DROP TABLE "A"; DROP TABLE "B"'), /incompleto/);
});
