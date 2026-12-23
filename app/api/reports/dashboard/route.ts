import { requireStaff } from '@/lib/staff-session';
import prisma from '@/lib/prisma';
import { addDaysToDay, endOfDaySP, startOfDaySP, todaySP } from '@/lib/date-range';
import { NextResponse } from 'next/server';

/**
 * Agregação da dashboard NO SERVIDOR.
 *
 * Antes a tela baixava até 5.000 pedidos de 30 dias (com itens e cliente)
 * e somava tudo no navegador. Agora o backend devolve só os agregados do
 * período pedido (diário, status, produto, pagamento, ticket e período
 * anterior para a tendência) — payload pequeno e constante, qualquer que
 * seja o volume de pedidos. Trocar o período na tela = nova consulta aqui.
 *
 * Regras preservadas dos números antigos: pedidos de ficha
 * (`ficha_payment`) fora; cancelados entram no total/ticket/produtos/
 * pagamentos, mas não em "confirmadas".
 */
export async function GET(request: Request) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const daysRaw = searchParams.get('days') ?? '7';
    if (!/^\d+$/.test(daysRaw)) {
      return NextResponse.json({ error: 'days deve ser um inteiro positivo' }, { status: 400 });
    }
    const days = Math.min(Number(daysRaw), 90);
    if (days <= 0) {
      return NextResponse.json({ error: 'days deve ser um inteiro positivo' }, { status: 400 });
    }

    const endDay = todaySP();
    const startDay = addDaysToDay(endDay, -(days - 1));
    const prevEndDay = addDaysToDay(startDay, -1);
    const prevStartDay = addDaysToDay(prevEndDay, -(days - 1));
    const start = startOfDaySP(startDay)!;
    const end = endOfDaySP(endDay)!;
    const prevStart = startOfDaySP(prevStartDay)!;
    const prevEnd = endOfDaySP(prevEndDay)!;

    const where = {
      paymentMethod: { not: 'ficha_payment' as const },
      createdAt: { gte: start, lte: end },
    };

    const [dailyRaw, byStatus, byPayment, previous] = await Promise.all([
      prisma.$queryRaw<{ date: string; total: bigint | number; pending: bigint | number; confirmed: bigint | number; orders: bigint | number }[]>`
        SELECT
          TO_CHAR(DATE_TRUNC('day', "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM-DD') AS date,
          COALESCE(SUM("totalCents"), 0) AS total,
          COALESCE(SUM(CASE WHEN status = 'pending' THEN "totalCents" ELSE 0 END), 0) AS pending,
          COALESCE(SUM(CASE WHEN status NOT IN ('pending', 'cancelled', 'canceled') THEN "totalCents" ELSE 0 END), 0) AS confirmed,
          COUNT(*) AS orders
        FROM "Order"
        WHERE "paymentMethod" <> 'ficha_payment'
          AND "createdAt" >= ${start} AND "createdAt" <= ${end}
        GROUP BY DATE_TRUNC('day', "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')
        ORDER BY date ASC`,
      prisma.order.groupBy({
        by: ['status'],
        where,
        _sum: { totalCents: true },
        _count: { _all: true },
      }),
      prisma.order.groupBy({
        by: ['paymentMethod'],
        where,
        _sum: { totalCents: true },
        orderBy: { _sum: { totalCents: 'desc' } },
      }),
      prisma.order.aggregate({
        where: {
          paymentMethod: { not: 'ficha_payment' as const },
          createdAt: { gte: prevStart, lte: prevEnd },
        },
        _sum: { totalCents: true },
        _count: { _all: true },
      }),
    ]);

    // Produtos: SUM(priceCents * quantity) agrupado no banco, top 6 + Outros.
    const productRows = await prisma.$queryRaw<{ name: string | null; total: bigint | number }[]>`
      SELECT p.name AS name, COALESCE(SUM(oi."priceCents" * oi.quantity), 0) AS total
      FROM "OrderItem" oi
      INNER JOIN "Order" o ON o.id = oi."orderId"
      LEFT JOIN "Product" p ON p.id = oi."productId"
      WHERE o."paymentMethod" <> 'ficha_payment'
        AND o."createdAt" >= ${start} AND o."createdAt" <= ${end}
      GROUP BY p.name
      ORDER BY total DESC`;

    const dailyByDate = new Map(
      dailyRaw.map((row) => [
        row.date,
        {
          date: row.date,
          totalCents: Number(row.total),
          pendingCents: Number(row.pending),
          confirmedCents: Number(row.confirmed),
          orders: Number(row.orders),
        },
      ])
    );
    const daily = Array.from({ length: days }, (_, i) => {
      const date = addDaysToDay(startDay, i);
      return dailyByDate.get(date) ?? { date, totalCents: 0, pendingCents: 0, confirmedCents: 0, orders: 0 };
    });

    let totalCents = 0;
    let pendingCents = 0;
    let confirmedCents = 0;
    let orders = 0;
    for (const row of byStatus) {
      const sum = row._sum?.totalCents ?? 0;
      totalCents += sum;
      orders += typeof row._count === 'object' ? row._count._all ?? 0 : 0;
      if (row.status === 'pending') pendingCents += sum;
      else if (row.status !== 'cancelled' && row.status !== 'canceled') confirmedCents += sum;
    }

    const productTotals = productRows
      .map((row) => ({ name: row.name?.trim() || 'Sem nome', totalCents: Number(row.total) }))
      .filter((row) => row.totalCents > 0);
    const byProduct = productTotals.slice(0, 6);
    const othersCents = productTotals.slice(6).reduce((sum, row) => sum + row.totalCents, 0);
    if (othersCents > 0) byProduct.push({ name: 'Outros', totalCents: othersCents });

    return NextResponse.json({
      data: {
        days,
        startDate: startDay,
        endDate: endDay,
        daily,
        totals: {
          totalCents,
          pendingCents,
          confirmedCents,
          orders,
          ticketMedioCents: orders > 0 ? Math.round(totalCents / orders) : 0,
        },
        previous: {
          totalCents: previous._sum.totalCents ?? 0,
          orders: previous._count._all,
        },
        byProduct,
        byPayment: byPayment.map((row) => ({
          method: row.paymentMethod || 'desconhecido',
          totalCents: row._sum?.totalCents ?? 0,
        })),
      },
    });
  } catch (error) {
    console.error('Error fetching dashboard aggregate:', error);
    return NextResponse.json({ error: 'Failed to fetch dashboard' }, { status: 500 });
  }
}
