import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/staff-session';
import { verifyStaffCredentials } from '@/lib/staff-login';
import { TWO_FACTOR_MESSAGES } from '@/lib/two-factor/errors';
import { confirmOwnCode, fail, passwordAttemptAllowed, readFields } from '@/lib/two-factor/request';
import { loadTwoFactor, removeTwoFactor } from '@/lib/two-factor/service';
import { NextResponse } from 'next/server';

/**
 * Administrador remove a verificação de outro usuário (celular perdido). Confirma a própria identidade com o
 * código do app ou, se ainda não usa a verificação, com a senha.
 */
export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  const { userId, confirmation } = await readFields(request);
  if (!userId) return fail('Usuário não informado.');
  if (userId === auth.staff.userId) return fail('Para a sua conta, use "Verificação em duas etapas" no seu menu.');

  const { record } = await loadTwoFactor(auth.staff.userId);
  if (record?.enabledAt) {
    const refused = await confirmOwnCode(auth.staff.userId, confirmation);
    if (refused) return refused;
  } else {
    if (!passwordAttemptAllowed(request)) return fail(TWO_FACTOR_MESSAGES.locked, 429);
    const admin = await prisma.user.findUnique({ where: { id: auth.staff.userId }, select: { email: true } });
    if (!(await verifyStaffCredentials(admin?.email, confirmation))) return fail('Senha incorreta.');
  }

  await removeTwoFactor(userId);
  console.log(`[2FA] Verificação do usuário ${userId} removida pelo administrador ${auth.staff.userId}`);
  return NextResponse.json({ ok: true });
}
