import { cookies } from 'next/headers';
import { createHmac } from 'crypto';
import { USE_SECURE_COOKIES } from '@/lib/customer-session-cookie';
import { describeDevice } from '@/lib/two-factor/device-label';
import { alertStaffLater } from './alerts';
import { isMissingTable, saveProfile } from './service';

const COOKIE_DAYS = 400; // o máximo que os navegadores aceitam

const sign = (text: string) => createHmac('sha256', process.env.NEXTAUTH_SECRET ?? '').update(text).digest('hex');

/** Marca este navegador como conhecido do usuário. Devolve false na primeira vez. Não dispensa senha nem código. */
async function recognizeDevice(userId: string): Promise<boolean> {
  const jar = await cookies();
  const name = `${USE_SECURE_COOKIES ? '__Secure-' : ''}viandas.known-${sign(`name:${userId}`).slice(0, 12)}`;
  const value = sign(`known-device:${userId}`);
  const known = jar.get(name)?.value === value;
  jar.set(name, value, { httpOnly: true, secure: USE_SECURE_COOKIES, sameSite: 'lax', path: '/', maxAge: COOKIE_DAYS * 24 * 60 * 60 });
  return known;
}

/** Login concluído: grava o último acesso e avisa se o aparelho é novo. Uma falha aqui nunca impede a entrada. */
export async function registerLogin(user: { id: string }, userAgent: string | null) {
  try {
    const known = await recognizeDevice(user.id);
    const now = new Date();
    await saveProfile(user.id, { lastLoginAt: now });
    if (known) return;
    const when = now.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    alertStaffLater(
      'new_device',
      {
        subject: 'Entrada na sua conta em um aparelho novo',
        text: `Sua conta entrou no sistema em um aparelho novo: ${describeDevice(userAgent)}, em ${when}. Se não foi você, troque a senha em Meu perfil.`,
      },
      user.id
    );
  } catch (error) {
    if (!isMissingTable(error)) console.error('[perfil] Último acesso não gravado:', error);
  }
}
