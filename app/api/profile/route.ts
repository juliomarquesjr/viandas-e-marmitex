import { parseChanges } from '@/lib/profile/rules';
import { isMissingTable, loadProfile, saveProfile } from '@/lib/profile/service';
import { requireStaff } from '@/lib/staff-session';
import { NextResponse } from 'next/server';

/** Dados e preferências de quem está logado. Nome, e-mail, senha e foto continuam em /api/users. */
export async function GET() {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  const profile = await loadProfile(auth.staff.userId, auth.staff.role);
  return profile ? NextResponse.json(profile) : NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
}

/** Grava só os campos enviados, sempre na própria conta. */
export async function PUT(request: Request) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  const { userId, role } = auth.staff;
  const { data, error } = parseChanges(await request.json().catch(() => null), role);
  if (!data) return NextResponse.json({ error }, { status: 400 });
  try {
    await saveProfile(userId, data);
  } catch (err) {
    if (isMissingTable(err)) return NextResponse.json({ error: 'Estes dados ainda não estão disponíveis neste sistema.' }, { status: 503 });
    throw err;
  }
  return NextResponse.json(await loadProfile(userId, role));
}
