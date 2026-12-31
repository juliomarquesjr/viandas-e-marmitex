import { requireStaff } from '@/lib/staff-session';
import { countRecoveryCodes, getRequiredFrom, listDevices, loadTwoFactor, trustedDays } from '@/lib/two-factor/service';
import { NextResponse } from 'next/server';

/** Situação da verificação em duas etapas de quem está logado. */
export async function GET() {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  const { userId, role } = auth.staff;

  const { available, record } = await loadTwoFactor(userId);
  if (!available) return NextResponse.json({ available: false, enabled: false });

  const enabled = !!record?.enabledAt;
  const [requiredFrom, devices, recoveryCodesLeft] = await Promise.all([
    role === 'admin' ? getRequiredFrom() : null,
    enabled ? listDevices(userId, role) : [],
    enabled ? countRecoveryCodes(userId) : 0,
  ]);
  return NextResponse.json({
    available: true,
    enabled,
    requiredFrom: requiredFrom?.toISOString() ?? null,
    trustedDays: trustedDays(role),
    recoveryCodesLeft,
    devices,
  });
}
