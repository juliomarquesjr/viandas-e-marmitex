import { requireStaff } from '@/lib/staff-session';
import { forgetDevices } from '@/lib/two-factor/service';
import { NextResponse } from 'next/server';

/** Esquece um dispositivo próprio (?id=...) ou todos. */
export async function DELETE(request: Request) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  const id = new URL(request.url).searchParams.get('id') || undefined;
  await forgetDevices(auth.staff.userId, id);
  return NextResponse.json({ ok: true });
}
