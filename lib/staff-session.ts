import { authOptions } from '@/lib/auth';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';

/** Perfis de funcionário. Quem faz login como cliente não tem nenhum deles. */
export const STAFF_ROLES = ['admin', 'pdv'] as const;

export interface StaffSession {
  userId: string;
  name: string;
  /** Como a pessoa quer ser chamada; sem isso, o nome completo. */
  displayName: string;
  role: string;
}

/**
 * Funcionário logado (admin ou PDV). Devolve a sessão ou a resposta pronta para retornar.
 *
 * Checar só "existe sessão" não basta: é o perfil (admin ou pdv) que separa funcionário
 * de cliente, e é por ele que esta função decide.
 */
export async function requireStaff(): Promise<{ staff: StaffSession } | { error: NextResponse }> {
  const session = await getServerSession(authOptions);
  const role = session?.user?.role;

  if (!session?.user?.id || !role) {
    return { error: NextResponse.json({ error: 'Não autenticado' }, { status: 401 }) };
  }
  if (!(STAFF_ROLES as readonly string[]).includes(role)) {
    return { error: NextResponse.json({ error: 'Sem permissão' }, { status: 403 }) };
  }
  return { staff: { userId: session.user.id, name: session.user.name ?? '', displayName: session.user.displayName || session.user.name || '', role } };
}

/** Só o administrador (o perfil PDV não passa). */
export async function requireAdmin(): Promise<{ staff: StaffSession } | { error: NextResponse }> {
  const auth = await requireStaff();
  if ('error' in auth) return auth;
  if (auth.staff.role !== 'admin') {
    return { error: NextResponse.json({ error: 'Apenas o administrador pode fazer isso' }, { status: 403 }) };
  }
  return auth;
}

/** Cliente logado na área do cliente (sessão separada da de funcionário). */
export async function requireCustomer(): Promise<{ customerId: string } | { error: NextResponse }> {
  const { getCustomerSession } = await import('@/lib/customer-auth');
  const session = await getCustomerSession();
  if (!session?.user?.customerId) {
    return { error: NextResponse.json({ error: 'Não autenticado' }, { status: 401 }) };
  }
  return { customerId: session.user.customerId };
}

/**
 * Funcionário OU cliente logado. Para rotas compartilhadas entre as duas áreas
 * (ex.: gerar QR Pix, geocodificar, servir imagem local) que não podem ficar públicas.
 */
export async function requireAnySession(): Promise<{ error: NextResponse } | { ok: true }> {
  const staff = await requireStaff();
  if (!('error' in staff)) return { ok: true };
  const customer = await requireCustomer();
  if (!('error' in customer)) return { ok: true };
  return { error: NextResponse.json({ error: 'Não autenticado' }, { status: 401 }) };
}
