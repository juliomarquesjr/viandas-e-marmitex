import { requireAdmin } from '@/lib/staff-session';
import { fail } from '@/lib/two-factor/request';
import { getRequiredFrom, setRequiredFrom } from '@/lib/two-factor/service';
import { NextResponse } from 'next/server';

const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/** Desde quando a verificação é obrigatória para administradores (null = opcional). */
export async function GET() {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  return NextResponse.json({ requiredFrom: (await getRequiredFrom())?.toISOString() ?? null });
}

export async function PUT(request: Request) {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  const day = (await request.json().catch(() => null))?.requiredFrom;
  if (day !== null && !isDay(day)) return fail('Data inválida.');
  await setRequiredFrom(day);
  return NextResponse.json({ requiredFrom: (await getRequiredFrom())?.toISOString() ?? null });
}
