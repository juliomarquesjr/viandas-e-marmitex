import { requireStaff } from '@/lib/staff-session';
import { NextRequest, NextResponse } from 'next/server';
import { endOfDaySP, startOfDaySP } from '@/lib/date-range';
import prisma from '@/lib/prisma';

interface TeleDeliveryByDay {
  date: string;
  quantity: number;
  totalCents: number;
}

// Uma linha por entrega: é o que diz de qual cliente ela é
interface TeleDeliverySale {
  id: string;
  createdAt: string;
  customerName: string | null; // null = venda avulsa
  quantity: number;
  totalCents: number;
}

export async function GET(request: NextRequest) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  try {
    const searchParams = request.nextUrl.searchParams;
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const productId = searchParams.get('productId') || '3d0379a9-ad65-454b-8069-38f326462218'; // Valor padrão
    // Só os totais por dia: os nomes dos clientes nem saem do banco
    const totalsOnly = searchParams.get('totalsOnly') === '1';

    if (!startDate || !endDate) {
      return NextResponse.json(
        { error: 'Parâmetros startDate e endDate são obrigatórios' },
        { status: 400 }
      );
    }

    // O dia é o dia em Brasília (ver lib/date-range.ts)
    const start = startOfDaySP(startDate);
    const end = endOfDaySP(endDate);

    if (!start || !end) {
      return NextResponse.json(
        { error: 'Datas inválidas' },
        { status: 400 }
      );
    }

    if (start > end) {
      return NextResponse.json(
        { error: 'Data inicial deve ser menor ou igual à data final' },
        { status: 400 }
      );
    }

    // Período com teto: relatório agregado, não listagem sem limite
    const periodDays = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
    if (periodDays > 366) {
      return NextResponse.json(
        { error: 'Período máximo de 366 dias' },
        { status: 400 }
      );
    }

    // Agregação por dia NO BANCO (antes baixava todos os pedidos+itens do
    // período e somava no servidor de aplicação).
    const [rows, items, product] = await Promise.all([
      prisma.$queryRaw<
        { date: string; quantity: bigint | number; total: bigint | number; sales: bigint | number }[]
      >`
      SELECT
        TO_CHAR(DATE_TRUNC('day', o."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM-DD') AS date,
        COALESCE(SUM(oi.quantity), 0) AS quantity,
        COALESCE(SUM(oi.quantity * oi."priceCents"), 0) AS total,
        COUNT(*) AS sales
      FROM "OrderItem" oi
      INNER JOIN "Order" o ON o.id = oi."orderId"
      WHERE oi."productId" = ${productId}
        AND o."createdAt" >= ${start} AND o."createdAt" <= ${end}
      GROUP BY DATE_TRUNC('day', o."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')
      ORDER BY date ASC`,
      // Limitado pelo teto de período acima e só com os campos que o relatório imprime
      totalsOnly ? [] : prisma.orderItem.findMany({
        where: { productId, order: { createdAt: { gte: start, lte: end } } },
        orderBy: { order: { createdAt: 'asc' } },
        select: {
          id: true,
          quantity: true,
          priceCents: true,
          order: { select: { createdAt: true, customer: { select: { name: true } } } },
        },
      }),
      prisma.product.findUnique({ where: { id: productId }, select: { name: true } }),
    ]);

    const sales: TeleDeliverySale[] = items.map((item) => ({
      id: item.id,
      createdAt: item.order.createdAt.toISOString(),
      customerName: item.order.customer?.name ?? null,
      quantity: item.quantity,
      totalCents: item.quantity * item.priceCents,
    }));

    const salesByDay: TeleDeliveryByDay[] = rows.map((row) => ({
      date: row.date,
      quantity: Number(row.quantity),
      totalCents: Number(row.total),
    }));
    const totalSales = rows.reduce((sum, row) => sum + Number(row.sales), 0);
    const totalAmountCents = salesByDay.reduce((sum, day) => sum + day.totalCents, 0);
    const averageAmountCents = totalSales > 0 ? Math.round(totalAmountCents / totalSales) : 0;
    const totalDays = salesByDay.length;

    return NextResponse.json({
      productName: product?.name ?? null,
      summary: {
        totalSales,
        totalAmountCents,
        averageAmountCents,
        totalDays,
      },
      salesByDay,
      sales,
      period: {
        startDate,
        endDate,
      },
    });
  } catch (error) {
    console.error('Erro ao buscar resumo de tele entrega:', error);
    return NextResponse.json(
      { error: 'Erro ao buscar dados de tele entrega' },
      { status: 500 }
    );
  }
}
