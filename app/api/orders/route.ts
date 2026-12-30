import { requireAdmin, requireStaff } from '@/lib/staff-session';
import { ORDER_STATUSES, isSalePaymentMethod, parseCents, priceSaleItems, saleTotals } from '@/lib/sales/pricing';
import { paginationMeta, parsePagination } from '@/lib/pagination';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { noonOfDaySP, parseDayRange, todaySP } from '@/lib/date-range';
import { publishToCustomer } from '@/lib/realtime';
import { decrementStockForItems, restoreStockForItems } from '@/lib/stock/orderStock';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';

// GET - Listar pedidos com filtros
export async function GET(request: Request) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    // Paginação sempre no servidor, com teto: size gigante é limitado,
    // nunca desliga a paginação (antes size>=1000 baixava tudo).
    const pagination = parsePagination(searchParams);
    if ('error' in pagination) {
      return NextResponse.json({ error: pagination.error }, { status: 400 });
    }
    const status = searchParams.get('status') || 'all';
    const q = searchParams.get('q')?.trim() || '';
    const withSummary = searchParams.get('summary') === '1';
    const customerId = searchParams.get('customerId') || null;
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    
    const where: any = {};
    
    // Filtro por status
    if (status !== 'all') {
      where.status = status;
    }
    
    // Filtro por cliente
    if (customerId) {
      where.customerId = customerId;
    }
    
    // Filtro por data: o dia é o dia em Brasília (ver lib/date-range.ts)
    const range = parseDayRange(startDate, endDate);
    if (range === 'invalid') {
      return NextResponse.json({ error: 'Período inválido' }, { status: 400 });
    }
    if (range) {
      where.createdAt = range;
    }
    
    // Excluir pagamentos de ficha da lista de vendas
    where.paymentMethod = {
      not: 'ficha_payment'
    };

    // Busca textual no servidor (antes a tela baixava tudo e filtrava)
    if (q) {
      where.OR = [
        { id: { contains: q, mode: 'insensitive' } },
        { customer: { name: { contains: q, mode: 'insensitive' } } },
        { customer: { phone: { contains: q } } },
      ];
    }
    
    const [orders, total, summary] = await Promise.all([
      prisma.order.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          subtotalCents: true,
          discountCents: true,
          deliveryFeeCents: true,
          totalCents: true,
          paymentMethod: true,
          cashReceivedCents: true,
          changeCents: true,
          createdAt: true,
          customer: {
            select: {
              id: true,
              name: true,
              phone: true,
              address: true,
              imageUrl: true
            }
          },
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  imageUrl: true
                }
              }
            }
          }
        }
      }),
      prisma.order.count({ where }),
      // Resumo do período/filtro agregado no banco, só quando a tela pede
      withSummary
        ? (async () => {
            const [all, avulsas, ficha, other, productGroups] = await Promise.all([
              prisma.order.aggregate({ where, _sum: { totalCents: true }, _count: { _all: true } }),
              prisma.order.aggregate({ where: { ...where, customerId: null }, _sum: { totalCents: true }, _count: { _all: true } }),
              prisma.order.aggregate({ where: { ...where, paymentMethod: 'invoice' }, _sum: { totalCents: true }, _count: { _all: true } }),
              prisma.order.aggregate({
                where: { ...where, customerId: { not: null }, paymentMethod: { notIn: ['ficha_payment', 'invoice'] } },
                _sum: { totalCents: true }, _count: { _all: true },
              }),
              prisma.orderItem.groupBy({
                by: ['productId'],
                where: { order: where },
                _sum: { quantity: true },
                orderBy: { _sum: { quantity: 'desc' } },
                take: 50,
              }),
            ]);
            const products = await prisma.product.findMany({
              where: { id: { in: productGroups.map((g) => g.productId) } },
              select: { id: true, name: true },
            });
            const nameById = new Map(products.map((product) => [product.id, product.name]));
            const totalCents = all._sum.totalCents ?? 0;
            const avulsasCents = avulsas._sum.totalCents ?? 0;
            const fichaCents = ficha._sum.totalCents ?? 0;
            return {
              orders: all._count._all,
              totalCents,
              avulsas: { orders: avulsas._count._all, totalCents: avulsasCents },
              ficha: { orders: ficha._count._all, totalCents: fichaCents },
              other: { orders: other._count._all, totalCents: other._sum.totalCents ?? 0 },
              productSummary: productGroups.map((group) => ({
                productId: group.productId,
                productName: nameById.get(group.productId) ?? 'Produto',
                totalQuantity: group._sum.quantity ?? 0,
              })),
            };
          })()
        : Promise.resolve(null),
    ]);

    
    return NextResponse.json({
      data: orders,
      pagination: paginationMeta(pagination.page, pagination.size, total),
      ...(summary ? { summary } : {}),
    });
  } catch (error) {
    console.error('Error fetching orders:', error);
    return NextResponse.json(
      { error: 'Failed to fetch orders' },
      { status: 500 }
    );
  }
}

// POST - Criar novo pedido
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
    
    if (!isSalePaymentMethod(body.paymentMethod)) {
      return NextResponse.json({ error: 'Informe uma forma de pagamento válida.' }, { status: 400 });
    }
    // Ficha é dívida de alguém: sem cliente, não há de quem cobrar depois
    if (body.paymentMethod === 'invoice' && !body.customerId) {
      return NextResponse.json({ error: 'Vender na ficha exige um cliente.' }, { status: 400 });
    }

    // Preço sempre do cadastro, nunca do que a tela mandou (ver lib/sales/pricing.ts)
    const requested: unknown[] = Array.isArray(body.items) ? body.items : [];
    const productIds = requested.map((item: any) => item?.productId).filter((id) => typeof id === 'string');
    const products = await prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, priceCents: true, pricePerKgCents: true },
    });
    const priced = priceSaleItems(requested, new Map(products.map((p) => [p.id, p])));
    if ('error' in priced) {
      return priced.priceChanges
        ? NextResponse.json({ error: priced.error, code: 'PRICE_CHANGED', products: priced.priceChanges }, { status: 409 })
        : NextResponse.json({ error: priced.error }, { status: 400 });
    }
    const { items: itemsData, subtotalCents } = priced;

    const totals = saleTotals(subtotalCents, body.discountCents, body.deliveryFeeCents, itemsData.length);
    if ('error' in totals) return NextResponse.json({ error: totals.error }, { status: 400 });
    const { discountCents, deliveryFeeCents, totalCents } = totals;

    // Verificar estoque antes de criar o pedido
    for (const item of itemsData) {
      const product = await prisma.product.findUnique({
        where: { id: item.productId },
        select: { 
          id: true, 
          name: true, 
          stockEnabled: true, 
          stock: true 
        }
      });
      
      if (!product) {
        return NextResponse.json(
          { error: `Product with ID ${item.productId} not found` },
          { status: 400 }
        );
      }
      
      if (product.stockEnabled && product.stock !== null) {
        if (product.stock < item.quantity) {
          return NextResponse.json(
            { error: `Estoque insuficiente para "${product.name}".` },
            { status: 400 }
          );
        }
      }
    }
    
    // Determinar status baseado no método de pagamento
    const status = body.paymentMethod === 'invoice' ? 'pending' : 'confirmed';
    
    // Preparar dados adicionais de pagamento
    const additionalData: any = {};
    if (body.paymentMethod === 'cash' && body.cashReceivedCents !== undefined) {
      const received = parseCents(body.cashReceivedCents);
      if (received === null) return NextResponse.json({ error: 'Valor recebido inválido.' }, { status: 400 });
      additionalData.cashReceivedCents = received;
      additionalData.changeCents = Math.max(0, received - totalCents);
    }
    
    // Se uma data customizada foi fornecida (apenas para admins), usar ela: meio-dia em Brasília
    // Só o admin pode informar a data: esconder o seletor na tela não basta, a API também confere
    if (body.customSaleDate && session.user.role === 'admin') {
      const customDate = noonOfDaySP(body.customSaleDate);

      // Não aceita data futura nem data inválida
      if (customDate && body.customSaleDate <= todaySP()) {
        additionalData.createdAt = customDate;
      }
    }
    
    // Criar pedido e atualizar estoque em uma transação
    const order = await prisma.$transaction(async (prisma) => {
      // Criar pedido
      const newOrder = await prisma.order.create({
        data: {
          customerId: body.customerId || null,
          status,
          subtotalCents,
          discountCents,
          deliveryFeeCents,
          totalCents,
          paymentMethod: body.paymentMethod,
          ...additionalData,
          items: {
            create: itemsData
          }
        },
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
        }
      });
      
      await decrementStockForItems(prisma, itemsData);
      
      return newOrder;
    });

    // Compra na ficha e pagamento mudam o saldo do cliente
    await publishToCustomer(order.customerId, 'ficha.updated');
    
    return NextResponse.json(order);
  } catch (error) {
    console.error('Error creating order:', error);
    return NextResponse.json(
      { error: 'Failed to create order' },
      { status: 500 }
    );
  }
}

// PUT - Atualizar status do pedido (apenas para administradores: mudar o status quita ou reabre a ficha)
export async function PUT(request: Request) {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    
    const body = await request.json();
    
    if (!body.id) {
      return NextResponse.json(
        { error: 'Order ID is required' },
        { status: 400 }
      );
    }
    
    // Preparar dados para atualização
    const updateData: any = {};
    
    if (body.status) {
      if (!(ORDER_STATUSES as readonly unknown[]).includes(body.status)) {
        return NextResponse.json({ error: 'Status inválido.' }, { status: 400 });
      }
      updateData.status = body.status;
    }
    
    if (body.paymentMethod) {
      if (!isSalePaymentMethod(body.paymentMethod)) {
        return NextResponse.json({ error: 'Forma de pagamento inválida.' }, { status: 400 });
      }
      updateData.paymentMethod = body.paymentMethod;
    }
    
    // Se for um pagamento de ficha, vincular ao pedido original
    if (body.fichaPaymentForOrderId) {
      updateData.fichaPaymentForOrderId = body.fichaPaymentForOrderId;
    }
    
    const order = await prisma.order.update({
      where: { id: body.id },
      data: updateData,
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            phone: true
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
      }
    });

    await publishToCustomer(order.customerId, 'ficha.updated');
    
    return NextResponse.json(order);
  } catch (error) {
    console.error('Error updating order:', error);
    return NextResponse.json(
      { error: 'Failed to update order' },
      { status: 500 }
    );
  }
}

// DELETE - Excluir pedido (apenas para administradores)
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
        { error: 'Order ID is required' },
        { status: 400 }
      );
    }
    
    // Verificar se o pedido existe
    const order = await prisma.order.findUnique({
      where: { id },
      select: {
        id: true,
        customerId: true,
        items: {
          select: {
            productId: true,
            quantity: true,
          },
        },
      },
    });
    
    if (!order) {
      return NextResponse.json(
        { error: 'Order not found' },
        { status: 404 }
      );
    }
    
    await prisma.$transaction(async (tx) => {
      await restoreStockForItems(tx, order.items);

      // Excluir itens primeiro (devido à restrições de chave estrangeira)
      await tx.orderItem.deleteMany({
        where: { orderId: id }
      });

      // Excluir pedido
      await tx.order.delete({
        where: { id }
      });
    });
    
    await publishToCustomer(order.customerId, 'ficha.updated');

    return NextResponse.json({ message: 'Order deleted successfully' });
  } catch (error) {
    console.error('Error deleting order:', error);
    // Verificar se é um erro de constraint
    if (error instanceof Error && error.message.includes('foreign key constraint')) {
      return NextResponse.json(
        { error: 'Não é possível excluir o pedido pois ele possui registros relacionados.' },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: 'Failed to delete order' },
      { status: 500 }
    );
  }
}