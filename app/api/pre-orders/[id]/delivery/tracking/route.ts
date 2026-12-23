import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { paginationMeta, parsePagination } from '@/lib/pagination';
import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';

// GET - Obter histórico completo de rastreamento
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { id: preOrderId } = await params;

    const preOrder = await prisma.preOrder.findUnique({
      where: { id: preOrderId },
      select: {
        id: true,
        customerId: true
      }
    });

    if (!preOrder) {
      return NextResponse.json(
        { error: 'Pre-order not found' },
        { status: 404 }
      );
    }

    // Verificar permissões (apenas admin)
    // Clientes devem usar a rota /api/customer/pre-orders/[id]/delivery/tracking
    if (session.user.role !== 'admin') {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Histórico de tracking paginado (teto por página; front pede a próxima)
    const pagination = parsePagination(new URL(request.url).searchParams, { defaultSize: 100 });
    if ('error' in pagination) {
      return NextResponse.json({ error: pagination.error }, { status: 400 });
    }
    const [tracking, total] = await Promise.all([
      prisma.deliveryTracking.findMany({
        where: { preOrderId },
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { timestamp: 'asc' },
      }),
      prisma.deliveryTracking.count({ where: { preOrderId } }),
    ]);

    return NextResponse.json({
      tracking,
      pagination: paginationMeta(pagination.page, pagination.size, total),
    });
  } catch (error) {
    console.error('Error fetching tracking history:', error);
    return NextResponse.json(
      { error: 'Failed to fetch tracking history' },
      { status: 500 }
    );
  }
}

