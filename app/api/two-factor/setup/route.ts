import { verifyStaffCredentials } from '@/lib/staff-login';
import { fail, passwordAttemptAllowed, readFields, resolveEnrollee } from '@/lib/two-factor/request';
import { TWO_FACTOR_MESSAGES } from '@/lib/two-factor/errors';
import { loadTwoFactor, startSetup } from '@/lib/two-factor/service';
import { otpauthUri } from '@/lib/two-factor/totp';
import { NextResponse } from 'next/server';
import QRCode from 'qrcode';

const ISSUER = 'Viandas e Marmitex';

/** Começa o cadastro: confere a senha e devolve o QR code para o aplicativo. */
export async function POST(request: Request) {
  const fields = await readFields(request);
  const enrollee = await resolveEnrollee(request, fields);
  if ('error' in enrollee) return enrollee.error;
  const { user } = enrollee;

  // Logado: pede a senha de novo, para ninguém cadastrar o próprio celular numa sessão esquecida aberta
  if (!fields.email) {
    if (!passwordAttemptAllowed(request)) return fail(TWO_FACTOR_MESSAGES.locked, 429);
    if (!(await verifyStaffCredentials(user.email, fields.password))) return fail('Senha incorreta.');
  }

  if (!(await loadTwoFactor(user.id)).available) return fail('Recurso indisponível neste sistema.', 503);
  const secret = await startSetup(user.id);
  if (!secret) return fail('A verificação em duas etapas já está ativa.', 409);

  const qrCode = await QRCode.toDataURL(otpauthUri(secret, user.email, ISSUER), { width: 220, margin: 1 });
  return NextResponse.json({ qrCode, secret }, { headers: { 'Cache-Control': 'no-store' } });
}
