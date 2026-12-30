import { Client } from 'pg';

/**
 * Restaura um backup gerado por generateBackupContent.
 *
 * Tudo roda em UMA transação, inclusive apagar e recriar os tipos: qualquer
 * erro desfaz tudo e o banco fica exatamente como estava. Nenhum erro é
 * ignorado, porque um erro ignorado é dado que sumiu sem ninguém saber.
 */
export async function restoreBackup(client: Client, sql: string): Promise<void> {
  const commands = splitSqlCommands(sql).filter((command) => !/^(SET|SELECT)\s/i.test(command));
  if (commands.length === 0) throw new Error('O arquivo não tem nenhum comando para restaurar.');

  // Um COMMIT no arquivo encerraria a transação e tiraria a garantia de desfazer tudo
  const forbidden = commands.find((c) => /^(BEGIN|START|COMMIT|END|ROLLBACK|ABORT|SAVEPOINT|RELEASE|PREPARE)\b/i.test(c));
  if (forbidden) throw new Error(`Comando não permitido no backup: ${forbidden.slice(0, 80)}`);

  await client.query('BEGIN');
  try {
    await client.query('SET LOCAL search_path TO public');
    await client.query('SET LOCAL standard_conforming_strings = on');

    const existingIndexes = async () =>
      new Set<string>(
        (await client.query(`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`)).rows.map((r) => r.indexname)
      );
    let indexes: Set<string> | null = null;

    for (const raw of commands) {
      const command = fixLegacyArrayColumn(raw);

      // Os índices das restrições UNIQUE já nasceram com a tabela
      const index = /^CREATE (?:UNIQUE )?INDEX "?([^"\s]+)"? /i.exec(command);
      if (index) {
        indexes ??= await existingIndexes();
        if (indexes.has(index[1])) continue;
      }

      try {
        await client.query(command);
      } catch (error: any) {
        throw new Error(`${error.message} (comando: ${command.slice(0, 120)})`);
      }
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

/**
 * Backups baixados antes desta correção gravaram a lista de dias da janela de
 * pedidos com um tipo inválido ("ARRAY") e o valor em JSON ('[1,2]'). É a única
 * coluna de lista que o sistema tinha; aqui ela é lida no formato certo.
 */
function fixLegacyArrayColumn(command: string): string {
  if (command.startsWith('CREATE TABLE "OrderWindow"')) {
    return command.replace('"weekdays" ARRAY', '"weekdays" INTEGER[]');
  }
  if (command.startsWith('INSERT INTO "OrderWindow" ')) {
    return command.replace(/, '\[([\d,]*)\]', /g, ", '{$1}', ");
  }
  return command;
}

/**
 * Separa o arquivo em comandos. Ponto e vírgula, linha em branco e "--" dentro
 * de um texto (observação do cliente, modelo de mensagem) fazem parte do texto.
 */
export function splitSqlCommands(sql: string): string[] {
  const commands: string[] = [];
  let current = '';
  let i = 0;

  while (i < sql.length) {
    const char = sql[i];

    if (char === "'" || char === '"') {
      // A aspa dobrada ('') fecha e reabre em seguida: o resultado é o mesmo
      const end = sql.indexOf(char, i + 1);
      if (end === -1) throw new Error('Arquivo incompleto: há um texto que não termina.');
      current += sql.slice(i, end + 1);
      i = end + 1;
    } else if (char === '-' && sql[i + 1] === '-') {
      const end = sql.indexOf('\n', i);
      i = end === -1 ? sql.length : end;
    } else if (char === ';') {
      if (current.trim()) commands.push(current.trim());
      current = '';
      i++;
    } else {
      current += char;
      i++;
    }
  }

  if (current.trim()) throw new Error('Arquivo incompleto: o último comando não termina.');
  return commands;
}
