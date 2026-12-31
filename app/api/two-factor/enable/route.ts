import { fail, readFields, resolveEnrollee } from '@/lib/two-factor/request';
import { TWO_FACTOR_MESSAGES } from '@/lib/two-factor/errors';
import { finishSetup } from '@/lib/two-factor/service';
import { NextResponse } from 'next/server';

/** Conclui o cadastro com o primeiro código do aplicativo e devolve os códigos de recuperação (só desta vez). */
export async function POST(request: Request) {
  const fields = await readFields(request);
  const enrollee = await resolveEnrollee(request, fields);
  if ('error' in enrollee) return enrollee.error;

  const recoveryCodes = await finishSetup(enrollee.user.id, fields.code ?? '');
  if (!recoveryCodes) return fail(TWO_FACTOR_MESSAGES.invalid);
  return NextResponse.json({ recoveryCodes }, { headers: { 'Cache-Control': 'no-store' } });
}
