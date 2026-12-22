import { requireStaff } from '@/lib/staff-session';
import { paginationMeta, parsePagination } from '@/lib/pagination';
import { authOptions } from '@/lib/auth';
import { createFichaPaymentOrder } from '@/lib/ficha-payment';
import prisma from '@/lib/prisma';
import { noonOfDaySP } from '@/lib/date-range';
import { publishToCustomer } from '@/lib/realtime';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';

// POST - Registrar pagamento de ficha
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await request.json();

    // Data do pagamento (opcional): precisa ser um dia de verdade
    if (body.paymentDate && !noonOfDaySP(body.paymentDate)) {
      return NextResponse.json({ error: 'Data do pagamento inválida' }, { status: 400 });
    }

    // Validação básica
    if (!body.customerId || !body.amountCents || body.amountCents <= 0) {
      return NextResponse.json(
        { error: 'Customer ID and valid amount are required' },
        { status: 400 }
      );
    }

    // Verificar método de pagamento válido
    const validPaymentMethods = ['cash', 'credit', 'debit', 'pix'];
    if (!body.paymentMethod || !validPaymentMethods.includes(body.paymentMethod)) {
      return NextResponse.json(
        { error: 'Valid payment method is required (cash, credit, debit, pix)' },
        { status: 400 }
      );
    }

    // Verificar se o cliente existe
    const customer = await prisma.customer.findUnique({
      where: { id: body.customerId }
    });

    if (!customer) {
      return NextResponse.json(
        { error: 'Customer not found' },
        { status: 404 }
      );
    }

    // Criar um pedido especial para registrar o pagamento
    const paymentOrder = await createFichaPaymentOrder({
      customerId: body.customerId,
      amountCents: body.amountCents,
      paymentMethod: body.paymentMethod,
      paymentDate: body.paymentDate,
      cashReceivedCents: body.cashReceivedCents,
      changeCents: body.changeCents,
    });

    await publishToCustomer(paymentOrder.customerId, 'ficha.updated');

    return NextResponse.json(paymentOrder);
  } catch (error) {
    console.error('Error creating ficha payment:', error);
    return NextResponse.json(
      { error: 'Failed to create ficha payment' },
      { status: 500 }
    );
  }
}

// GET - Obter saldo devedor do cliente
export async function GET(request: Request) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const customerId = searchParams.get('customerId');

    if (!customerId) {
      return NextResponse.json(
        { error: 'Customer ID is required' },
        { status: 400 }
      );
    }

    const pagination = parsePagination(searchParams, { defaultSize: 50 });
    if ('error' in pagination) {
      return NextResponse.json({ error: pagination.error }, { status: 400 });
    }
    const pendingWhere = {
      customerId,
      status: 'pending',
      paymentMethod: { not: 'ficha_payment' as const },
    };
    const paymentsWhere = { customerId, paymentMethod: 'ficha_payment' as const };

    // Totais agregados no banco; listas paginadas (front pede a próxima página)
    const [pendingAgg, paymentsAgg, pendingOrders, fichaPayments, pendingTotal, paymentsTotal] =
      await Promise.all([
        prisma.order.aggregate({ where: pendingWhere, _sum: { totalCents: true } }),
        prisma.order.aggregate({ where: paymentsWhere, _sum: { totalCents: true } }),
        prisma.order.findMany({
          where: pendingWhere,
          skip: pagination.skip,
          take: pagination.take,
          orderBy: { createdAt: 'desc' },
          select: { id: true, totalCents: true },
        }),
        prisma.order.findMany({
          where: paymentsWhere,
          skip: pagination.skip,
          take: pagination.take,
          select: {
            id: true,
            totalCents: true,
            createdAt: true,
            status: true,
            paymentMethod: true,
            cashReceivedCents: true,
            changeCents: true,
          },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.order.count({ where: pendingWhere }),
        prisma.order.count({ where: paymentsWhere }),
      ]);

    const totalPending = pendingAgg._sum.totalCents ?? 0;
    const totalPayments = paymentsAgg._sum.totalCents ?? 0;

    return NextResponse.json({
      balanceCents: totalPending - totalPayments,
      pendingOrders,
      fichaPayments,
      totalPending,
      totalPayments,
      pagination: {
        pendingOrders: paginationMeta(pagination.page, pagination.size, pendingTotal),
        fichaPayments: paginationMeta(pagination.page, pagination.size, paymentsTotal),
      },
    });
  } catch (error) {
    console.error('Error fetching customer balance:', error);
    return NextResponse.json(
      { error: 'Failed to fetch customer balance' },
      { status: 500 }
    );
  }
}

// DELETE - Excluir pagamento de ficha
export async function DELETE(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'admin') {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json(
        { error: 'Payment ID is required' },
        { status: 400 }
      );
    }

    // Verificar se o pagamento existe e é realmente um pagamento de ficha
    const payment = await prisma.order.findUnique({
      where: {
        id,
        paymentMethod: 'ficha_payment'
      }
    });

    if (!payment) {
      return NextResponse.json(
        { error: 'Ficha payment not found or not a valid ficha payment' },
        { status: 404 }
      );
    }

    // Excluir pagamento de ficha
    await prisma.order.delete({
      where: {
        id,
        paymentMethod: 'ficha_payment' // Ensure it's actually a ficha payment
      }
    });

    await publishToCustomer(payment.customerId, 'ficha.updated');

    return NextResponse.json({ message: 'Ficha payment deleted successfully' });
  } catch (error) {
    console.error('Error deleting ficha payment:', error);
    // Verificar se é um erro de constraint
    if (error instanceof Error && error.message.includes('foreign key constraint')) {
      return NextResponse.json(
        { error: 'Não é possível excluir o pagamento pois ele possui registros relacionados.' },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: 'Failed to delete ficha payment' },
      { status: 500 }
    );
  }
}
