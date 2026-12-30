import { generateBackupContent } from '@/lib/backup/generate';
import { restoreBackup } from '@/lib/backup/restore';
import { authOptions } from '@/lib/auth';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { Client } from 'pg';

export async function POST(req: Request) {
  let autoBackup: { filename: string; data: string } | null = null;
  let client: Client | null = null;

  try {
    const session = await getServerSession(authOptions);

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    if (session.user.role !== 'admin') {
      return NextResponse.json(
        { error: 'Acesso negado. Apenas administradores podem restaurar backups.' },
        { status: 403 }
      );
    }

    const formData = await req.formData() as unknown as FormData;
    const fileEntry = formData.get('file');
    const file = fileEntry instanceof File ? fileEntry : null;
    const confirmed = String(formData.get('confirmed')) === 'true';
    const autoBackupEnabled = String(formData.get('autoBackup')) === 'true';

    if (!file) {
      return NextResponse.json({ error: 'Arquivo de backup é obrigatório' }, { status: 400 });
    }

    if (!confirmed) {
      return NextResponse.json(
        { error: 'Confirmação é obrigatória. Por favor, confirme explicitamente a restauração.' },
        { status: 400 }
      );
    }

    if (!file.name.endsWith('.sql')) {
      return NextResponse.json({ error: 'Arquivo deve ser um arquivo SQL (.sql)' }, { status: 400 });
    }

    const maxSize = 100 * 1024 * 1024;
    if (file.size > maxSize) {
      return NextResponse.json({ error: 'Arquivo muito grande. Tamanho máximo: 100MB' }, { status: 400 });
    }

    if (file.size === 0) {
      return NextResponse.json({ error: 'Arquivo vazio' }, { status: 400 });
    }

    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      return NextResponse.json({ error: 'DATABASE_URL não configurada' }, { status: 500 });
    }

    const sql = Buffer.from(await file.arrayBuffer()).toString('utf8');
    if (!/\b(CREATE TABLE|INSERT INTO)\b/i.test(sql)) {
      return NextResponse.json({ error: 'Arquivo não parece ser um backup SQL válido' }, { status: 400 });
    }

    client = new Client({ connectionString: databaseUrl });
    await client.connect();

    // Backup automático antes de restaurar. Se ele falhar, nada é restaurado.
    if (autoBackupEnabled) {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const content = await generateBackupContent(client);
      autoBackup = {
        filename: `auto-backup-before-restore-${timestamp}.sql`,
        data: `data:application/sql;base64,${Buffer.from(content, 'utf8').toString('base64')}`,
      };
    }

    const startTime = Date.now();
    await restoreBackup(client, sql);
    const elapsedTime = Date.now() - startTime;
    console.log(`[RESTORE] Restauração concluída com sucesso em ${elapsedTime}ms`);

    return NextResponse.json({ success: true, message: 'Backup restaurado com sucesso!', autoBackup, elapsedTime });
  } catch (error: any) {
    console.error('[RESTORE] Erro ao restaurar, nada foi alterado:', error);
    return NextResponse.json(
      { error: `Erro ao restaurar backup. Nenhum dado foi alterado. Detalhe: ${error.message}`, autoBackup },
      { status: 500 }
    );
  } finally {
    if (client) {
      try { await client.end(); } catch { /* ignorar */ }
    }
  }
}
