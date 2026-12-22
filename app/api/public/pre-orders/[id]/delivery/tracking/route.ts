import prisma from '@/lib/prisma';
import { paginationMeta, parsePagination } from '@/lib/pagination';
import { NextRequest, NextResponse } from 'next/server';

// GET - Obter histórico completo de rastreamento (público, sem autenticação)
// Esta rota permite que clientes acessem o histórico via link compartilhado
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: preOrderId } = await params;

    // Verificar se o pré-pedido existe
    const preOrder = await prisma.preOrder.findUnique({
      where: { id: preOrderId },
      select: {
        id: true
      }
    });

    if (!preOrder) {
      return NextResponse.json(
        { error: 'Pré-pedido não encontrado' },
        { status: 404 }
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

