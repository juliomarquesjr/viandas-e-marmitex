import { isValidDay } from '@/lib/daily-menu';
import { listMenuOverviews } from '@/lib/daily-menu-db';
import { requireAdmin } from '@/lib/staff-session';
import prisma from '@/lib/prisma';
import { paginationMeta, parsePagination } from '@/lib/pagination';
import { NextRequest, NextResponse } from 'next/server';

// GET - Resumos dos cardápios com os itens de cada seção (só administrador). ?from=AAAA-MM-DD&to=AAAA-MM-DD
export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;

  const from = request.nextUrl.searchParams.get('from') ?? undefined;
  const to = request.nextUrl.searchParams.get('to') ?? undefined;
  if ((from && !isValidDay(from)) || (to && !isValidDay(to))) {
    return NextResponse.json({ error: 'Datas inválidas' }, { status: 400 });
  }
  const pagination = parsePagination(request.nextUrl.searchParams, { defaultSize: 100 });
  if ('error' in pagination) return NextResponse.json({ error: pagination.error }, { status: 400 });
  try {
    const [menus, total] = await Promise.all([
      listMenuOverviews({ from, to, limit: pagination.take, offset: pagination.skip }),
      prisma.dailyMenu.count({
        where: { date: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } },
      }),
    ]);
    return NextResponse.json({ menus, pagination: paginationMeta(pagination.page, pagination.size, total) });
  } catch (error) {
    console.error('Error listing menus:', error);
    return NextResponse.json({ error: 'Erro ao buscar os cardápios' }, { status: 500 });
  }
}
