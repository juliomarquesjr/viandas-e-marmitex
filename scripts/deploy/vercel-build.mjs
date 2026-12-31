// Build da Vercel (vercel.json): confere as migrations, compila e só então atualiza o banco.
// Qualquer falha interrompe o deploy e a versão atual continua no ar.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { planFor, unapprovedMigrations } from './migration-rules.mjs';

const MIGRATIONS_DIR = new URL('../../prisma/migrations/', import.meta.url);

function stop(message) {
  console.error(`\n[migrations] Publicação interrompida. ${message}\n`);
  process.exit(1);
}

function run(command, args, env = process.env) {
  const { status } = spawnSync(command, args, { stdio: 'inherit', env });
  return status === 0;
}

let plan;
try {
  plan = planFor(process.env);
} catch (error) {
  stop(error.message);
}

const migrations = readdirSync(MIGRATIONS_DIR)
  .map((name) => ({ name, file: new URL(`${name}/migration.sql`, MIGRATIONS_DIR) }))
  .filter(({ file }) => existsSync(file))
  .map(({ name, file }) => ({ name, sql: readFileSync(file, 'utf8') }));
const unapproved = unapprovedMigrations(migrations);
if (unapproved.length > 0) {
  const list = unapproved.map(({ name, risks }) => `\n  - ${name}: ${risks.join('; ')}`).join('');
  stop(`Falta o ok do responsável para:${list}\nVeja docs/bancos-de-dados.md.`);
}

// O build vem antes: se o código não compilar, o banco nem é tocado
if (!run('npm', ['run', 'build'])) stop('O build falhou; o banco não foi alterado.');

if (!plan.migrate) {
  console.log(`[migrations] Nada a aplicar: ${plan.reason}.`);
} else {
  console.log(`[migrations] Aplicando no banco: ${plan.target}`);
  if (!run('npx', ['prisma', 'migrate', 'deploy'], { ...process.env, DATABASE_URL: plan.url })) {
    stop(`A migration falhou no banco ${plan.target}. Veja "Se a migration falhar" em docs/bancos-de-dados.md.`);
  }
}
