import { requireStaff } from '@/lib/staff-session';
import { confirmOwnCode, fail, readFields } from '@/lib/two-factor/request';
import { isRequiredNow, removeTwoFactor } from '@/lib/two-factor/service';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  if (await isRequiredNow(auth.staff.role)) {
    return fail('A verificação em duas etapas é obrigatória para administradores.', 403);
  }
  const { code } = await readFields(request);
  const refused = await confirmOwnCode(auth.staff.userId, code);
  if (refused) return refused;
  await removeTwoFactor(auth.staff.userId);
  return NextResponse.json({ ok: true });
}
