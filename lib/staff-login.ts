import prisma from '@/lib/prisma';
import bcrypt from 'bcryptjs';

/**
 * Primeiro passo do login de funcionário: senha, ou o token emitido depois do reconhecimento facial
 * (chega no campo da senha e começa com "eyJ"). Devolve o usuário ativo ou null.
 * Quem chama ainda precisa cuidar da verificação em duas etapas.
 */
export async function verifyStaffCredentials(email?: string, password?: string) {
  if (!email || !password) return null;

  if (password.startsWith('eyJ')) {
    const { verifyFacialAuthToken } = await import('@/lib/facial-auth-token');
    const payload = verifyFacialAuthToken(password);
    if (!payload) return null;
    if (payload.email !== email) {
      console.warn('[AUTH] Email do token não corresponde ao email fornecido');
      return null;
    }
    const user = await prisma.user.findUnique({ where: { email, active: true } });
    if (user && user.id !== payload.userId) {
      console.warn('[AUTH] ID do token não corresponde ao ID do usuário');
      return null;
    }
    return user;
  }

  const user = await prisma.user.findUnique({ where: { email, active: true } });
  if (!user?.password || !(await bcrypt.compare(password, user.password))) return null;
  return user;
}
