import { authOptions } from '@/lib/auth';
import { dateStringSP, endOfDaySP, startOfDaySP } from '@/lib/date-range';
import prisma from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';

// GET - Generate customer closing report for a specific period
export async function GET(
  request: Request,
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

    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const resolvedParams = await params;
    const customerId = resolvedParams.id;

    // Validate required parameters
    if (!customerId) {
      return NextResponse.json(
        { error: 'Customer ID is required' },
        { status: 400 }
      );
    }

    if (!startDate || !endDate) {
      return NextResponse.json(
        { error: 'Start date and end date are required' },
        { status: 400 }
      );
    }

    // Debug log to trace the issue
    console.log('Report API - Received parameters:', {
      customerId,
      startDate,
      endDate
    });

    // Verify customer exists
    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        doc: true,
        barcode: true,
        address: true,
        active: true,
        createdAt: true
      }
    });

    if (!customer) {
      return NextResponse.json(
        { error: 'Customer not found' },
        { status: 404 }
      );
    }

    // O período vai do começo do primeiro dia ao fim do último, em Brasília (ver lib/date-range.ts)
    const startDateTime = startOfDaySP(startDate);
    const endDateTime = endOfDaySP(endDate);
    if (!startDateTime || !endDateTime || endDateTime < startDateTime) {
      return NextResponse.json({ error: 'Período inválido' }, { status: 400 });
    }
    if (endDateTime.getTime() - startDateTime.getTime() > 366 * 86_400_000) {
      return NextResponse.json({ error: 'Período máximo de 366 dias' }, { status: 400 });
    }
    const REPORT_LIMIT = 2000;

    // Get all orders for the customer in the period
    const periodOrders = await prisma.order.findMany({
      where: {
        customerId,
        createdAt: {
          gte: startDateTime,
          lte: endDateTime
        },
        paymentMethod: {
          not: 'ficha_payment' // Exclude ficha payments from consumption
        }
      },
      include: {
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
      },
      take: REPORT_LIMIT,
    });

    // Get all pending orders (debt balance)
    const pendingOrders = await prisma.order.findMany({
      where: {
        customerId,
        status: 'pending',
        paymentMethod: {
          not: 'ficha_payment'
        }
      },
      include: {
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
      },
      take: REPORT_LIMIT,
    });

    // Get all ficha payments for the customer
    const fichaPayments = await prisma.order.findMany({
      where: {
        customerId,
        paymentMethod: 'ficha_payment'
      },
      select: {
        id: true,
        totalCents: true,
        createdAt: true,
        status: true
      },
      orderBy: {
        createdAt: 'desc'
      },
      take: REPORT_LIMIT,
    });

    const [totalPeriodOrders, totalPendingOrders, totalFichaPayments] = await Promise.all([
      prisma.order.count({
        where: {
          customerId,
          createdAt: { gte: startDateTime, lte: endDateTime },
          paymentMethod: { not: 'ficha_payment' },
        },
      }),
      prisma.order.count({
        where: { customerId, status: 'pending', paymentMethod: { not: 'ficha_payment' } },
      }),
      prisma.order.count({ where: { customerId, paymentMethod: 'ficha_payment' } }),
    ]);

    // Calculate totals
    const periodConsumptionCents = periodOrders.reduce((sum, order) => sum + order.totalCents, 0);
    const pendingAmountCents = pendingOrders.reduce((sum, order) => sum + order.totalCents, 0);

    const fichaPaymentsInPeriod = fichaPayments.filter(payment => {
      return payment.createdAt >= startDateTime && payment.createdAt <= endDateTime;
    });

    // Filtrar pagamentos de ficha até a data de final do fechamento (para cálculo do saldo devedor)
    const fichaPaymentsUntilEndDate = fichaPayments.filter(payment => {
      return payment.createdAt <= endDateTime;
    });

    // Filtrar pedidos pendentes até a data de final do fechamento (para cálculo do saldo devedor)
    const pendingOrdersUntilEndDate = pendingOrders.filter(order => {
      return order.createdAt <= endDateTime;
    });

    const totalPaymentsInPeriodCents = fichaPaymentsInPeriod.reduce(
      (sum, payment) => sum + payment.totalCents,
      0
    );

    // Calcular total de pagamentos até a data de final do fechamento (não incluir pagamentos posteriores)
    const totalPaymentsUntilEndDateCents = fichaPaymentsUntilEndDate.reduce(
      (sum, payment) => sum + payment.totalCents,
      0
    );

    // Calcular total de pedidos pendentes até a data de final do fechamento
    const pendingAmountUntilEndDateCents = pendingOrdersUntilEndDate.reduce(
      (sum, order) => sum + order.totalCents,
      0
    );

    // Saldo devedor deve considerar apenas pedidos pendentes e pagamentos até a data de final do fechamento
    const debtBalanceCents = pendingAmountUntilEndDateCents - totalPaymentsUntilEndDateCents;

    // Separate pending orders by period (in period vs outside period)
    const pendingInPeriod = pendingOrders.filter(order => 
      order.createdAt >= startDateTime && order.createdAt <= endDateTime
    );
    const pendingOutsidePeriod = pendingOrders.filter(order => 
      order.createdAt < startDateTime || order.createdAt > endDateTime
    );

    const pendingInPeriodCents = pendingInPeriod.reduce((sum, order) => sum + order.totalCents, 0);
    const pendingOutsidePeriodCents = pendingOutsidePeriod.reduce((sum, order) => sum + order.totalCents, 0);

    // Calcular resumo mensal (agrupar por mês dentro do período)
    const monthlySummary: Array<{
      month: string;
      monthFormatted: string;
      initialBalanceCents: number;
      purchasesCents: number;
      paymentsCents: number;
      monthlyBalanceCents: number;
      finalBalanceCents: number;
      status: 'devedor' | 'credito' | 'zerado';
    }> = [];

    try {
      // Calcular saldo inicial (antes do período)
      const ordersBeforePeriod = pendingOrders.filter(o => {
        const orderDate = new Date(o.createdAt);
        return orderDate < startDateTime;
      });
      const paymentsBeforePeriod = fichaPayments.filter(p => {
        const paymentDate = new Date(p.createdAt);
        return paymentDate < startDateTime;
      });
      const initialBalanceCents = 
        ordersBeforePeriod.reduce((sum, o) => sum + o.totalCents, 0) -
        paymentsBeforePeriod.reduce((sum, p) => sum + p.totalCents, 0);

      // Agrupar transações do período por mês
      const monthlyGroups = new Map<string, {
        purchases: number;
        payments: number;
      }>();

      // Adicionar todas as compras do período (pendentes e confirmadas)
      periodOrders.forEach(order => {
        try {
          const orderDate = new Date(order.createdAt);
          const monthKey = dateStringSP(orderDate).slice(0, 7);
          if (!monthlyGroups.has(monthKey)) {
            monthlyGroups.set(monthKey, { purchases: 0, payments: 0 });
          }
          const group = monthlyGroups.get(monthKey);
          if (group) {
            // Soma ao total de compras
            group.purchases += order.totalCents;
            
            // Se o pedido já está confirmado (pago), ele também conta como pagamento imediato
            // para não afetar o saldo devedor acumulado
            if (order.status === 'confirmed') {
              group.payments += order.totalCents;
            }
          }
        } catch (err) {
          console.error('Error processing order date:', err);
        }
      });

      // Adicionar pagamentos do período
      fichaPaymentsInPeriod.forEach(payment => {
        try {
          const paymentDate = new Date(payment.createdAt);
          const monthKey = dateStringSP(paymentDate).slice(0, 7);
          if (!monthlyGroups.has(monthKey)) {
            monthlyGroups.set(monthKey, { purchases: 0, payments: 0 });
          }
          const group = monthlyGroups.get(monthKey);
          if (group) {
            group.payments += payment.totalCents;
          }
        } catch (err) {
          console.error('Error processing payment date:', err);
        }
      });

      // Ordenar meses e calcular saldos acumulados
      const sortedMonths = Array.from(monthlyGroups.keys()).sort();
      let accumulatedBalance = initialBalanceCents;

      sortedMonths.forEach((monthKey) => {
        const group = monthlyGroups.get(monthKey);
        if (!group) return;

        const monthlyBalance = group.purchases - group.payments;
        const initialBalance = accumulatedBalance;
        accumulatedBalance += monthlyBalance;

        const [year, month] = monthKey.split('-');
        const monthFormatted = `${month}/${year}`;

        monthlySummary.push({
          month: monthKey,
          monthFormatted,
          initialBalanceCents: initialBalance,
          purchasesCents: group.purchases,
          paymentsCents: group.payments,
          monthlyBalanceCents: monthlyBalance,
          finalBalanceCents: accumulatedBalance,
          status: accumulatedBalance > 0 ? 'devedor' : accumulatedBalance < 0 ? 'credito' : 'zerado'
        });
      });
    } catch (error) {
      console.error('Error calculating monthly summary:', error);
      // Continua sem o resumo mensal se houver erro
    }

    // Prepare report data
    const reportData = {
      customer,
      period: {
        startDate,
        endDate,
        startDateTime,
        endDateTime
      },
      summary: {
        periodConsumptionCents,
        debtBalanceCents,
        pendingAmountCents,
        totalPaymentsCents: totalPaymentsInPeriodCents,
        pendingInPeriodCents,
        pendingOutsidePeriodCents
      },
      details: {
        periodOrders,
        pendingOrders: {
          inPeriod: pendingInPeriod,
          outsidePeriod: pendingOutsidePeriod,
          all: pendingOrders
        },
        fichaPayments
      },
      monthlySummary,
      metadata: {
        generatedAt: new Date(),
        totalPeriodOrders,
        totalPendingOrders,
        totalFichaPayments,
        limit: REPORT_LIMIT,
        truncated:
          totalPeriodOrders > periodOrders.length ||
          totalPendingOrders > pendingOrders.length ||
          totalFichaPayments > fichaPayments.length,
      }
    };

    return NextResponse.json(reportData);
  } catch (error) {
    console.error('Error generating customer report:', error);
    return NextResponse.json(
      { error: 'Failed to generate customer report' },
      { status: 500 }
    );
  }
}