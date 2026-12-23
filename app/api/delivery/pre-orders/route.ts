import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { paginationMeta, parsePagination } from '@/lib/pagination';
import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';

// GET - Listar pré-pedidos atribuídos ao entregador logado
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const pagination = parsePagination(new URL(request.url).searchParams, { defaultSize: 50 });
    if ('error' in pagination) {
      return NextResponse.json({ error: pagination.error }, { status: 400 });
    }
    const where = { deliveryPersonId: session.user.id };
    // Buscar pré-pedidos atribuídos a este entregador (página a página)
    const [preOrders, total] = await Promise.all([
      prisma.preOrder.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            phone: true,
            address: true
          }
        },
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true
              }
            }
          }
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
      }),
      prisma.preOrder.count({ where }),
    ]);

    return NextResponse.json({
      data: preOrders,
      pagination: paginationMeta(pagination.page, pagination.size, total),
    });
  } catch (error) {
    console.error('Error fetching delivery pre-orders:', error);
    return NextResponse.json(
      { error: 'Failed to fetch pre-orders' },
      { status: 500 }
    );
  }
}

