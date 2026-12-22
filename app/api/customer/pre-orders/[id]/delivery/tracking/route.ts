import { getCustomerSession } from '@/lib/customer-auth';
import prisma from '@/lib/prisma';
import { paginationMeta, parsePagination } from '@/lib/pagination';
import { NextRequest, NextResponse } from 'next/server';

// GET - Obter histórico completo de rastreamento (para cliente)
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getCustomerSession();
    if (!session) {
      return NextResponse.json(
        { error: 'Não autenticado' },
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
        { error: 'Pré-pedido não encontrado' },
        { status: 404 }
      );
    }

    // Verificar se o pré-pedido pertence ao cliente autenticado
    if (preOrder.customerId !== session.user.customerId) {
      return NextResponse.json(
        { error: 'Acesso negado' },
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
      { error: 'Erro ao buscar histórico de rastreamento' },
      { status: 500 }
    );
  }
}

