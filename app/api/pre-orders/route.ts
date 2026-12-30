import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { parseDayRange } from '@/lib/date-range';
import { AWAITING_MESSAGE, CLOSED_MESSAGE, isAwaitingApproval, isClosedOnline } from '@/lib/online-ordering';
import { publishToCustomer } from '@/lib/realtime';
import { requireStaff } from '@/lib/staff-session';
import { paginationMeta, parsePagination } from '@/lib/pagination';
import { canNotifyOnWhatsapp, notifyOrderEvent } from '@/lib/messages/order-status-send';
import {
  isCashMethod,
  isPaymentMethod,
  settle,
  type PaymentMethod,
} from '@/app/admin/pre-orders/lib/payment';
import {
  StockShortError,
  decrementStockForItems,
  releasePreOrderReservation,
  reserveStockForItems,
} from '@/lib/stock/orderStock';
import {
  isWeightBasedProduct,
  roundWeightKg,
  validateWeightKg,
  weightPriceCents,
} from '@/lib/weight';
import { saleTotals } from '@/lib/sales/pricing';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';

const preOrderCustomerSelect = {
  id: true,
  name: true,
  phone: true,
  imageUrl: true,
  address: true,
  phoneIsWhatsapp: true,
};

const preOrderItemProductSelect = {
  id: true,
  name: true,
  imageUrl: true,
  pricePerKgCents: true,
  productType: true,
};

/** Falta de saldo ao reservar vira 409 com a mensagem pronta para a tela. */
function stockShortResponse(error: unknown) {
  if (!(error instanceof StockShortError)) return null;
  return NextResponse.json(
    { error: error.message, code: 'OUT_OF_STOCK', products: error.shortages },
    { status: 409 }
  );
}

type PricingProduct = {
  id: string;
  name: string;
  priceCents: number;
  pricePerKgCents: number | null;
};

type PreOrderItemData = {
  productId: string;
  quantity: number;
  priceCents: number;
  weightKg: number | null;
};

/**
 * Normaliza os itens recebidos aplicando as mesmas regras do PDV:
 * produto por quilo entra com peso válido, quantidade 1 e preço calculado a
 * partir do preço por quilo; produto unitário exige valor unitário cadastrado.
 * O preço vem sempre do cadastro, nunca do payload.
 */
function buildPreOrderItems(
  items: any[],
  productsMap: Map<string, PricingProduct>
): { error: string } | { itemsData: PreOrderItemData[]; subtotalCents: number } {
  const itemsData: PreOrderItemData[] = [];
  let subtotalCents = 0;

  for (const item of items) {
    const product = productsMap.get(item.productId);

    if (!product) {
      return { error: `Product with ID ${item.productId} not found` };
    }

    if (isWeightBasedProduct(product)) {
      const rawWeight = Number(item.weightKg);

      if (!Number.isFinite(rawWeight) || rawWeight <= 0) {
        return {
          error: `Produto "${product.name}" é vendido por quilo: informe o peso do item.`,
        };
      }

      const weightKg = roundWeightKg(rawWeight);
      const weightError = validateWeightKg(weightKg);

      if (weightError) {
        return { error: `Produto "${product.name}": ${weightError}` };
      }

      const priceCents = weightPriceCents(product.pricePerKgCents ?? 0, weightKg);
      subtotalCents += priceCents;
      itemsData.push({
        productId: product.id,
        quantity: 1,
        priceCents,
        weightKg,
      });
      continue;
    }

    if (!product.priceCents || product.priceCents <= 0) {
      return { error: `Produto "${product.name}" não possui valor unitário válido.` };
    }

    const quantity = Math.max(1, Math.trunc(Number(item.quantity) || 1));
    subtotalCents += product.priceCents * quantity;
    itemsData.push({
      productId: product.id,
      quantity,
      priceCents: product.priceCents,
      weightKg: null,
    });
  }

  return { itemsData, subtotalCents };
}

/** O aviso pelo WhatsApp só vale com um cliente que tem WhatsApp; sem ele, o switch fica desligado. */
async function wantsNotice(requested: unknown, customerId: string | null | undefined): Promise<boolean> {
  if (requested !== true || !customerId) return false;
  const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: { phone: true, phoneIsWhatsapp: true } });
  return canNotifyOnWhatsapp(customer);
}

// GET - Listar pré-pedidos com filtros
export async function GET(request: Request) {
  // Telefone, endereço e itens dos clientes: só para funcionário logado (a lista e o pedido por id)
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  
  // Se um ID foi fornecido, retornar um pré-pedido específico
  if (id) {
    return getPreOrderById(id);
  }
  
  // Caso contrário, listar pré-pedidos com filtros
  try {
    const { searchParams } = new URL(request.url);
    const pagination = parsePagination(searchParams, { defaultSize: 50 });
    if ('error' in pagination) {
      return NextResponse.json({ error: pagination.error }, { status: 400 });
    }
    const customerId = searchParams.get('customerId') || null;
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    // Filtros de etapa no servidor: a tela filtra sem precisar baixar tudo.
    const deliveryStatusParam = searchParams.get('deliveryStatus');
    const approval = searchParams.get('approval');
    const source = searchParams.get('source');
    const stage = searchParams.get('stage');
    const q = (searchParams.get('q') || '').trim();
    const excludeCancelled = ['1', 'true'].includes((searchParams.get('excludeCancelled') || '').toLowerCase());
    const DELIVERY_STATUSES = ['pending','preparing','ready','out_for_delivery','in_transit','delivered','cancelled'];
    const deliveryStatuses = deliveryStatusParam
      ? deliveryStatusParam.split(',').map((value) => value.trim()).filter(Boolean)
      : [];
    if (deliveryStatuses.some((value) => !DELIVERY_STATUSES.includes(value))) {
      return NextResponse.json({ error: 'deliveryStatus inválido' }, { status: 400 });
    }
    if (approval && !['awaiting','accepted','rejected','cancelled'].includes(approval)) {
      return NextResponse.json({ error: 'approval inválido' }, { status: 400 });
    }
    if (source && !['online','staff'].includes(source)) {
      return NextResponse.json({ error: 'source inválido' }, { status: 400 });
    }
    const STAGES = ['aprovacao','fila','producao','pronto','rota','cobrar','faturado','cancelado'];
    if (stage && !STAGES.includes(stage)) {
      return NextResponse.json({ error: 'stage inválido' }, { status: 400 });
    }
    if (q.length > 100) {
      return NextResponse.json({ error: 'Busca muito longa' }, { status: 400 });
    }

    // Recorte-base do resumo: período + cliente + busca. Etapa/cancelados NÃO
    // entram aqui, senão a trilha colapsaria ao filtrar por uma etapa.
    const summaryWhere: any = {};
    if (customerId) summaryWhere.customerId = customerId;
    const range = parseDayRange(startDate, endDate);
    if (range === 'invalid') {
      return NextResponse.json({ error: 'Período inválido' }, { status: 400 });
    }
    if (range) summaryWhere.createdAt = range;
    if (q) {
      summaryWhere.OR = [
        { id: { contains: q, mode: 'insensitive' } },
        { notes: { contains: q, mode: 'insensitive' } },
        { customer: { is: { name: { contains: q, mode: 'insensitive' } } } },
        { customer: { is: { phone: { contains: q } } } },
        { items: { some: { product: { is: { name: { contains: q, mode: 'insensitive' } } } } } },
      ];
    }

    const awaitingCondition = { source: 'online', approval: 'awaiting' };
    const notAwaitingCondition = { NOT: { AND: [{ source: 'online' }, { approval: 'awaiting' }] } };
    const stageCondition = (() => {
      switch (stage) {
        case 'aprovacao': return awaitingCondition;
        case 'fila': return { AND: [notAwaitingCondition, { deliveryStatus: 'pending' }] };
        case 'producao': return { AND: [notAwaitingCondition, { deliveryStatus: 'preparing' }] };
        case 'pronto': return { AND: [notAwaitingCondition, { deliveryStatus: 'ready' }] };
        case 'rota': return { AND: [notAwaitingCondition, { deliveryStatus: { in: ['out_for_delivery', 'in_transit'] } }] };
        case 'cobrar': return { AND: [notAwaitingCondition, { deliveryStatus: 'delivered' }] };
        case 'cancelado': return { AND: [notAwaitingCondition, { deliveryStatus: 'cancelled' }] };
        // Faturado não é um registro de pré-pedido: a conversão apaga o pré-pedido.
        case 'faturado': return { id: { in: [] } };
        default: return null;
      }
    })();

    const where: any = { ...summaryWhere };
    const andConditions: any[] = [];
    if (deliveryStatuses.length === 1) where.deliveryStatus = deliveryStatuses[0];
    if (deliveryStatuses.length > 1) where.deliveryStatus = { in: deliveryStatuses };
    if (approval) where.approval = approval;
    if (source) where.source = source;
    if (stageCondition) andConditions.push(stageCondition);
    if (excludeCancelled && stage !== 'cancelado') {
      andConditions.push({ deliveryStatus: { not: 'cancelled' } });
    }
    if (andConditions.length) where.AND = andConditions;

    // Itens da trilha acompanham o recorte da lista; aguardando aprovação só
    // entra quando o operador filtrou justamente por aprovação.
    const itemsWhere: any = { ...where };
    if (stage !== 'aprovacao') {
      itemsWhere.AND = [...(itemsWhere.AND ?? []), notAwaitingCondition];
    }

    const [preOrders, total, byStatus, awaitingAgg, summaryTotal, stageRows, itemRows, itemsOrderCount] = await Promise.all([
      prisma.preOrder.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: stage === 'aprovacao' ? 'asc' : 'desc' },
        select: {
          id: true,
          customerId: true,
          subtotalCents: true,
          discountCents: true,
          deliveryFeeCents: true,
          totalCents: true,
          notes: true,
          createdAt: true,
          deliveryStatus: true,
          estimatedDeliveryTime: true,
          deliveryStartedAt: true,
          deliveredAt: true,
          // Pedido feito pelo cliente: a Mesa mostra o selo Online e a aprovação
          source: true,
          approval: true,
          respondedAt: true,
          rejectReason: true,
          notifyCustomer: true,
          customer: {
            select: preOrderCustomerSelect
          },
          deliveryPerson: {
            select: { id: true, name: true }
          },
          // A trilha do pedido na Mesa de Trabalho é montada a partir daqui.
          tracking: {
            select: { id: true, status: true, timestamp: true, notes: true },
            orderBy: { timestamp: 'asc' }
          },
          items: {
            include: {
              product: {
                select: preOrderItemProductSelect
              }
            }
          }
        }
      }),
      prisma.preOrder.count({ where }),
      prisma.preOrder.groupBy({
        by: ['deliveryStatus'],
        where: summaryWhere,
        _count: { _all: true },
        _sum: { totalCents: true },
      }),
      prisma.preOrder.aggregate({
        where: { ...summaryWhere, source: 'online', approval: 'awaiting' },
        _count: { _all: true },
        _sum: { totalCents: true },
      }),
      prisma.preOrder.count({ where: summaryWhere }),
      prisma.preOrder.groupBy({
        by: ['deliveryStatus', 'source', 'approval'],
        where: summaryWhere,
        _count: { _all: true },
        _sum: { totalCents: true },
      }),
      prisma.preOrderItem.groupBy({
        by: ['productId'],
        where: { preOrder: { is: itemsWhere } },
        _sum: { quantity: true, weightKg: true },
        _count: { _all: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 30,
      }),
      prisma.preOrder.count({ where: itemsWhere }),
    ]);

    const byDeliveryStatus: Record<string, { count: number; totalCents: number }> = {};
    let summaryTotalCents = 0;
    for (const row of byStatus) {
      const key = row.deliveryStatus ?? 'pending';
      byDeliveryStatus[key] = {
        count: row._count._all,
        totalCents: row._sum.totalCents ?? 0,
      };
      summaryTotalCents += row._sum.totalCents ?? 0;
    }

    // Etapa semântica da tela (aprovação tem precedência sobre o status de
    // entrega), agregada no servidor sobre todo o recorte — não só a página.
    const byStage: Record<string, { count: number; totalCents: number }> = {};
    for (const key of STAGES) byStage[key] = { count: 0, totalCents: 0 };
    for (const row of stageRows) {
      const stageKey =
        row.source === 'online' && row.approval === 'awaiting'
          ? 'aprovacao'
          : row.deliveryStatus === 'preparing'
            ? 'producao'
            : row.deliveryStatus === 'ready'
              ? 'pronto'
              : row.deliveryStatus === 'out_for_delivery' || row.deliveryStatus === 'in_transit'
                ? 'rota'
                : row.deliveryStatus === 'delivered'
                  ? 'cobrar'
                  : row.deliveryStatus === 'cancelled'
                    ? 'cancelado'
                    : 'fila';
      byStage[stageKey].count += row._count._all;
      byStage[stageKey].totalCents += row._sum.totalCents ?? 0;
    }
    const money = {
      openCents: ['fila', 'producao', 'pronto', 'rota', 'cobrar'].reduce(
        (sum, key) => sum + byStage[key].totalCents,
        0,
      ),
      dueCents: byStage.cobrar.totalCents,
      billedCents: byStage.faturado.totalCents,
    };

    const itemProducts = itemRows.length
      ? await prisma.product.findMany({
          where: { id: { in: itemRows.map((row) => row.productId) } },
          select: { id: true, name: true, pricePerKgCents: true },
        })
      : [];
    const productById = new Map(itemProducts.map((product) => [product.id, product]));
    const items = itemRows
      .map((row) => {
        const product = productById.get(row.productId);
        const kg = Number(row._sum.weightKg ?? 0);
        const byWeight = kg > 0;
        return {
          productId: row.productId,
          name: product?.name ?? 'Produto removido',
          units: byWeight ? 0 : (row._sum.quantity ?? 0),
          kg,
          byWeight,
        };
      })
      .sort((a, b) => (b.byWeight ? b.kg : b.units) - (a.byWeight ? a.kg : a.units));

    return NextResponse.json({
      data: preOrders,
      pagination: paginationMeta(pagination.page, pagination.size, total),
      summary: {
        total: summaryTotal,
        totalCents: summaryTotalCents,
        byDeliveryStatus,
        byStage,
        money,
        cancelledCount: byStage.cancelado.count,
        items,
        itemsOrderCount,
        awaiting: {
          count: awaitingAgg._count._all,
          totalCents: awaitingAgg._sum.totalCents ?? 0,
        },
      },
    });
  } catch (error) {
    console.error('Error fetching pre-orders:', error);
    return NextResponse.json(
      { error: 'Failed to fetch pre-orders' },
      { status: 500 }
    );
  }
}

// Função para obter um pré-pedido específico
async function getPreOrderById(id: string) {
  try {
    const preOrder = await prisma.preOrder.findUnique({
      where: { id },
      include: {
        customer: {
          select: preOrderCustomerSelect
        },
        items: {
          include: {
            product: true
          }
        }
      }
    });
    
    if (!preOrder) {
      return NextResponse.json(
        { error: 'Pre-order not found' },
        { status: 404 }
      );
    }

    
    return NextResponse.json(preOrder);
  } catch (error) {
    console.error('Error fetching pre-order:', error);
    return NextResponse.json(
      { error: 'Failed to fetch pre-order' },
      { status: 500 }
    );
  }
}

// POST - Converter pré-pedido em pedido
export async function POST(request: Request) {
  const url = new URL(request.url);
  const convert = url.searchParams.get('convert');
  
  if (convert === 'true') {
    return convertPreOrderToOrder(request);
  }
  
  // Criar novo pré-pedido (implementação existente)
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }
    
    const body = await request.json();
    
    // Validação básica
    if (!body.items || body.items.length === 0) {
      return NextResponse.json(
        { error: 'Pre-order must have at least one item' },
        { status: 400 }
      );
    }
    
    // Buscar produtos para validação
    const productIds = body.items.map((item: any) => item.productId);
    const products = await prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, priceCents: true, pricePerKgCents: true }
    });
    const productsMap = new Map(products.map(p => [p.id, p]));
    
    // Valida e precifica os itens (unitários e por quilo)
    const normalized = buildPreOrderItems(body.items, productsMap);
    
    if ('error' in normalized) {
      return NextResponse.json({ error: normalized.error }, { status: 400 });
    }
    
    const { itemsData, subtotalCents } = normalized;
    
    const totals = saleTotals(subtotalCents, body.discountCents, body.deliveryFeeCents, itemsData.length);
    if ('error' in totals) return NextResponse.json({ error: totals.error }, { status: 400 });
    const { discountCents, deliveryFeeCents, totalCents } = totals;
    const notifyCustomer = await wantsNotice(body.notifyCustomer, body.customerId);
    
    // Criar pré-pedido já reservando o estoque: o PDV passa a ver só o que sobra.
    // Sem saldo, a transação inteira é desfeita.
    const preOrder = await prisma.$transaction(async (tx) => {
      await reserveStockForItems(tx, itemsData);

      return tx.preOrder.create({
        data: {
          customerId: body.customerId || null,
          notifyCustomer,
          stockReserved: true,
          subtotalCents,
          discountCents,
          deliveryFeeCents,
          totalCents,
          notes: body.notes || null,
          items: {
            create: itemsData
          }
        },
        include: {
          customer: {
            select: preOrderCustomerSelect
          },
          items: {
            include: {
              product: {
                select: preOrderItemProductSelect
              }
            }
          }
        }
      });
    });

    await publishToCustomer(preOrder.customerId, 'pre-order.updated', { id: preOrder.id });

    // O pedido já está salvo: se o aviso falhar, o operador fica sabendo, mas nada é desfeito
    const customerNotice = notifyCustomer ? await notifyOrderEvent(preOrder.id, 'received') : null;
    
    return NextResponse.json({ ...preOrder, customerNotice });
  } catch (error) {
    const short = stockShortResponse(error);
    if (short) return short;
    console.error('Error creating pre-order:', error);
    return NextResponse.json(
      { error: 'Failed to create pre-order' },
      { status: 500 }
    );
  }
}

// Função para converter pré-pedido em pedido
async function convertPreOrderToOrder(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }
    
    const body = await request.json();
    
    if (!body.preOrderId) {
      return NextResponse.json(
        { error: 'Pre-order ID is required' },
        { status: 400 }
      );
    }

    /**
     * O Terminal manda o valor em centavos. O formato antigo — o mesmo método,
     * com o valor em reais — continua aceito e é convertido aqui, para existir
     * um caminho único de validação e gravação.
     */
    if (!isPaymentMethod(body.paymentMethod)) {
      return NextResponse.json(
        { error: 'Informe como o pedido foi pago.' },
        { status: 400 }
      );
    }

    const paymentMethod: PaymentMethod = body.paymentMethod;

    let receivedCents = 0;
    if (isCashMethod(paymentMethod)) {
      if (Number.isSafeInteger(body.cashReceivedCents)) {
        receivedCents = body.cashReceivedCents;
      } else if (typeof body.cashReceived === 'number') {
        receivedCents = Math.round(body.cashReceived * 100);
      }
    }

    // Obter o pré-pedido
    const preOrder = await prisma.preOrder.findUnique({
      where: { id: body.preOrderId },
      include: {
        customer: true,
        items: {
          include: {
            product: true
          }
        }
      }
    });
    
    if (!preOrder) {
      return NextResponse.json(
        { error: 'Pre-order not found' },
        { status: 404 }
      );
    }

    // Pedido do cliente que o admin ainda não aceitou não vira venda
    if (isAwaitingApproval(preOrder)) {
      return NextResponse.json({ error: AWAITING_MESSAGE, code: 'AWAITING_APPROVAL' }, { status: 409 });
    }
    if (isClosedOnline(preOrder)) {
      return NextResponse.json({ error: CLOSED_MESSAGE, code: 'ORDER_CLOSED' }, { status: 409 });
    }
    
    // Sem valor digitado, dinheiro contado é o valor exato da comanda.
    const settlement = settle(
      paymentMethod,
      isCashMethod(paymentMethod) && receivedCents === 0 ? preOrder.totalCents : receivedCents,
      preOrder.totalCents
    );

    if (!settlement.ok || !settlement.payment) {
      return NextResponse.json(
        {
          error:
            settlement.error ??
            `Faltam R$ ${(settlement.remainingCents / 100).toFixed(2)} para fechar a conta.`,
        },
        { status: 400 }
      );
    }

    // Fora do fechamento a narrowing se perde dentro da transação.
    const payment = settlement.payment;

    // Ficha é dívida de alguém: sem cliente, não há de quem cobrar depois.
    if (paymentMethod === 'invoice' && !preOrder.customerId) {
      return NextResponse.json(
        { error: 'Lançar na ficha exige um cliente no pedido.' },
        { status: 400 }
      );
    }

    // Pré-pedido com estoque reservado já baixou o saldo ao nascer: aqui não se
    // confere nem se baixa de novo. Pedido antigo (sem reserva) segue o caminho
    // de sempre: confere o saldo agora e baixa na transação.
    if (!preOrder.stockReserved) {
      // Verificar estoque antes de criar o pedido. A soma é por produto, não por
      // linha: um item por quilo ocupa uma linha por peso, e a baixa acontece em
      // todas elas.
      const requestedByProduct = new Map<string, number>();
      for (const item of preOrder.items) {
        requestedByProduct.set(
          item.productId,
          (requestedByProduct.get(item.productId) || 0) + item.quantity
        );
      }
    
      for (const [productId, requestedUnits] of requestedByProduct) {
        const product = await prisma.product.findUnique({
          where: { id: productId },
          select: { 
            id: true, 
            name: true, 
            stockEnabled: true, 
            stock: true 
          }
        });
      
        if (!product) {
          return NextResponse.json(
            { error: `Product with ID ${productId} not found` },
            { status: 400 }
          );
        }
      
        if (product.stockEnabled && product.stock !== null) {
          if (product.stock < requestedUnits) {
            return NextResponse.json(
              {
                error: `Estoque insuficiente para "${product.name}": ${requestedUnits} un. no pedido, ${product.stock} ${
                  product.stock === 1 ? 'disponível' : 'disponíveis'
                }.`
              },
              { status: 400 }
            );
          }
        }
      }
    
    }

    // Criar pedido e atualizar estoque em uma transação
    const order = await prisma.$transaction(async (prisma) => {
      // Ficha vira dívida: a venda nasce pendente. Qualquer outra forma já
      // entrou no caixa.
      const orderStatus = paymentMethod === 'invoice' ? 'pending' : 'confirmed';
      
      // Criar pedido
      const newOrder = await prisma.order.create({
        data: {
          customerId: preOrder.customerId || null,
          status: orderStatus,
          subtotalCents: preOrder.subtotalCents,
          discountCents: preOrder.discountCents,
          deliveryFeeCents: preOrder.deliveryFeeCents,
          totalCents: preOrder.totalCents,
          paymentMethod,
          // Só o dinheiro tem o que registrar aqui: quanto veio na mão e quanto
          // voltou. A lista de vendas e o recibo térmico leem estas colunas.
          cashReceivedCents: isCashMethod(paymentMethod) ? payment.receivedCents : null,
          changeCents: isCashMethod(paymentMethod) ? payment.changeCents : null,
          items: {
            create: preOrder.items.map(item => ({
              productId: item.productId,
              quantity: item.quantity,
              priceCents: item.priceCents,
              weightKg: item.weightKg ? parseFloat(item.weightKg.toString()) : null
            }))
          }
        },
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
      
      if (!preOrder.stockReserved) {
        await decrementStockForItems(prisma, preOrder.items);
      }
      
      // Excluir o pré-pedido após a conversão
      await prisma.preOrderItem.deleteMany({
        where: { preOrderId: preOrder.id }
      });
      
      await prisma.preOrder.delete({
        where: { id: preOrder.id }
      });
      
      return newOrder;
    });

    // O pré-pedido some e, se foi para a ficha, o saldo muda
    await publishToCustomer(order.customerId, 'pre-order.updated', { id: preOrder.id });
    if (paymentMethod === 'invoice') {
      await publishToCustomer(order.customerId, 'ficha.updated');
    }
    
    return NextResponse.json(order);
  } catch (error) {
    console.error('Error converting pre-order to order:', error);
    return NextResponse.json(
      { error: 'Failed to convert pre-order to order' },
      { status: 500 }
    );
  }
}

// PUT - Atualizar pré-pedido
export async function PUT(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }
    
    const body = await request.json();
    
    if (!body.id) {
      return NextResponse.json(
        { error: 'Pre-order ID is required' },
        { status: 400 }
      );
    }
    
    // Buscar produtos para validação
    const productIds = body.items?.map((item: any) => item.productId) || [];
    const products = productIds.length > 0 ? await prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, priceCents: true, pricePerKgCents: true }
    }) : [];
    const productsMap = new Map(products.map(p => [p.id, p]));
    
    // Valida e precifica os itens (unitários e por quilo)
    const normalized = buildPreOrderItems(body.items || [], productsMap);
    
    if ('error' in normalized) {
      return NextResponse.json({ error: normalized.error }, { status: 400 });
    }
    
    const { itemsData, subtotalCents } = normalized;
    
    const totals = saleTotals(subtotalCents, body.discountCents, body.deliveryFeeCents, itemsData.length);
    if ('error' in totals) return NextResponse.json({ error: totals.error }, { status: 400 });
    const { discountCents, deliveryFeeCents, totalCents } = totals;
    
    // Pedido do cliente aguardando resposta não é editado: o admin aceita ou recusa antes
    const current = await prisma.preOrder.findUnique({ where: { id: body.id }, select: { source: true, approval: true, customerId: true, notifyCustomer: true } });
    if (current && isAwaitingApproval(current)) {
      return NextResponse.json({ error: AWAITING_MESSAGE, code: 'AWAITING_APPROVAL' }, { status: 409 });
    }
    if (current && isClosedOnline(current)) {
      return NextResponse.json({ error: CLOSED_MESSAGE, code: 'ORDER_CLOSED' }, { status: 409 });
    }

    // Trocar para um cliente sem WhatsApp desliga o aviso; sem a chave no corpo, o switch fica como estava
    const notifyCustomer = body.notifyCustomer === undefined && body.customerId === undefined
      ? undefined
      : await wantsNotice(body.notifyCustomer ?? current?.notifyCustomer, body.customerId === undefined ? current?.customerId : body.customerId);

    // Atualizar pré-pedido: devolve a reserva antiga e reserva a nova na mesma
    // transação. Sem saldo para os itens novos, nada muda.
    const preOrder = await prisma.$transaction(async (tx) => {
      await releasePreOrderReservation(tx, body.id);
      await reserveStockForItems(tx, itemsData);

      return tx.preOrder.update({
        where: { id: body.id },
        data: {
          customerId: body.customerId,
          notifyCustomer,
          stockReserved: true,
          subtotalCents,
          discountCents,
          deliveryFeeCents,
          totalCents,
          notes: body.notes,
          items: {
            deleteMany: {},
            create: itemsData
          }
        },
        include: {
          customer: {
            select: preOrderCustomerSelect
          },
          items: {
            include: {
              product: {
                select: preOrderItemProductSelect
              }
            }
          }
        }
      });
    });

    await publishToCustomer(preOrder.customerId, 'pre-order.updated', { id: preOrder.id });
    
    return NextResponse.json(preOrder);
  } catch (error) {
    const short = stockShortResponse(error);
    if (short) return short;
    console.error('Error updating pre-order:', error);
    return NextResponse.json(
      { error: 'Failed to update pre-order' },
      { status: 500 }
    );
  }
}

// DELETE - Excluir pré-pedido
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
        { error: 'Pre-order ID is required' },
        { status: 400 }
      );
    }
    
    const owner = await prisma.preOrder.findUnique({ where: { id }, select: { customerId: true, source: true, approval: true } });
    if (owner && isAwaitingApproval(owner)) {
      return NextResponse.json({ error: AWAITING_MESSAGE, code: 'AWAITING_APPROVAL' }, { status: 409 });
    }

    await prisma.$transaction(async (tx) => {
      // O estoque reservado volta antes de o pedido sumir
      await releasePreOrderReservation(tx, id);

      // Excluir dados relacionados primeiro (devido à restrições de chave estrangeira)
      // Limpar tracking de entrega (latitudes/longitudes) para não manter dados órfãos
      await tx.deliveryTracking.deleteMany({
        where: { preOrderId: id }
      });

      // Excluir itens do pré-pedido
      await tx.preOrderItem.deleteMany({
        where: { preOrderId: id }
      });

      // Excluir pré-pedido (o cascade também limparia automaticamente, mas deixamos explícito)
      await tx.preOrder.delete({
        where: { id }
      });
    });

    await publishToCustomer(owner?.customerId, 'pre-order.updated', { id });

    return NextResponse.json({ message: 'Pre-order deleted successfully' });
  } catch (error) {
    console.error('Error deleting pre-order:', error);
    return NextResponse.json(
      { error: 'Failed to delete pre-order' },
      { status: 500 }
    );
  }
}
