import { getClientIP, checkRateLimit } from '@/lib/rate-limit';
import prisma from '@/lib/prisma';
import { verifyStaffCredentials } from '@/lib/staff-login';
import { requireStaff } from '@/lib/staff-session';
import { NextResponse } from 'next/server';
import { TWO_FACTOR_MESSAGES } from './errors';
import { loadTwoFactor, verifySecondFactor } from './service';

export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Corpo JSON só com os campos de texto; qualquer outra coisa vira campo ausente. */
export async function readFields(request: Request): Promise<Record<string, string | undefined>> {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return {};
  return Object.fromEntries(Object.entries(body).filter(([, value]) => typeof value === 'string'));
}

/** Freio para as rotas que conferem senha (por instância; o código do app tem limite próprio, no banco). */
export function passwordAttemptAllowed(request: Request): boolean {
  return checkRateLimit(`2fa:${getClientIP(request)}`, 20, 15 * 60 * 1000).allowed;
}

/**
 * Quem está cadastrando a verificação: o funcionário logado ou, no cadastro obrigatório durante o login,
 * quem acabou de informar e-mail e senha (ou o token do rosto).
 */
export async function resolveEnrollee(request: Request, fields: Record<string, string | undefined>) {
  if (fields.email) {
    if (!passwordAttemptAllowed(request)) return { error: fail(TWO_FACTOR_MESSAGES.locked, 429) };
    const user = await verifyStaffCredentials(fields.email, fields.password);
    return user ? { user } : { error: fail('Sua entrada expirou. Volte e entre de novo.', 401) };
  }
  const auth = await requireStaff();
  if ('error' in auth) return auth;
  const user = await prisma.user.findUnique({ where: { id: auth.staff.userId, active: true } });
  return user ? { user } : { error: fail('Não autenticado', 401) };
}

/** Pede o código do app (ou de recuperação) do próprio usuário. Devolve a resposta de erro, ou null se conferiu. */
export async function confirmOwnCode(userId: string, code?: string): Promise<NextResponse | null> {
  const { record } = await loadTwoFactor(userId);
  if (!record?.enabledAt) return fail('A verificação em duas etapas não está ativa.');
  if (!code) return fail('Informe o código.');
  const result = await verifySecondFactor(userId, code);
  if (result === 'ok') return null;
  return fail(TWO_FACTOR_MESSAGES[result], result === 'locked' ? 429 : 400);
}
