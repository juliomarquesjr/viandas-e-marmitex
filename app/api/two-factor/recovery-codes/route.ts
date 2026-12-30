import { requireStaff } from '@/lib/staff-session';
import { confirmOwnCode, readFields } from '@/lib/two-factor/request';
import { replaceRecoveryCodes } from '@/lib/two-factor/service';
import { NextResponse } from 'next/server';

/** Gera códigos de recuperação novos; os anteriores deixam de valer. */
export async function POST(request: Request) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  const { code } = await readFields(request);
  const refused = await confirmOwnCode(auth.staff.userId, code);
  if (refused) return refused;
  const recoveryCodes = await replaceRecoveryCodes(auth.staff.userId);
  return NextResponse.json({ recoveryCodes }, { headers: { 'Cache-Control': 'no-store' } });
}
