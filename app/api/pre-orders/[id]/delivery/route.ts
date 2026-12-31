import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { AWAITING_MESSAGE, CLOSED_MESSAGE, isAwaitingApproval, isClosedOnline } from '@/lib/online-ordering';
import { publishToCustomer } from '@/lib/realtime';
import { eventOfStatus } from '@/lib/messages/order-status-text';
import { notifyOrderEvent } from '@/lib/messages/order-status-send';
import { StockShortError, releasePreOrderReservation, reserveStockForItems } from '@/lib/stock/orderStock';
import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';

// GET - Obter informações de entrega do pré-pedido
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
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            phone: true,
            address: true
          }
        },
        deliveryPerson: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        tracking: {
          orderBy: {
            timestamp: 'desc'
          },
          take: 50 // Últimas 50 localizações
        }
      }
    });

    if (!preOrder) {
      return NextResponse.json(
        { error: 'Pre-order not found' },
        { status: 404 }
      );
    }

    // Verificar se o usuário tem permissão (admin ou entregador atribuído)
    // Clientes devem usar a rota /api/customer/pre-orders/[id]/delivery
    const isAdmin = session.user.role === 'admin';
    const isDeliveryPerson = preOrder.deliveryPersonId === session.user.id;

    if (!isAdmin && !isDeliveryPerson) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    return NextResponse.json(preOrder);
  } catch (error) {
    console.error('Error fetching delivery info:', error);
    return NextResponse.json(
      { error: 'Failed to fetch delivery info' },
      { status: 500 }
    );
  }
}

// PUT - Atualizar status ou localização de entrega
export async function PUT(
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

    // Apenas admin ou entregador atribuído pode atualizar
    const isAdmin = session.user.role === 'admin';

    const { id: preOrderId } = await params;
    const body = await request.json();

    const preOrder = await prisma.preOrder.findUnique({
      where: { id: preOrderId },
      select: {
        id: true,
        deliveryPersonId: true,
        deliveryStatus: true,
        deliveryStartedAt: true,
        source: true,
        approval: true
      }
    });

    if (!preOrder) {
      return NextResponse.json(
        { error: 'Pre-order not found' },
        { status: 404 }
      );
    }

    const isDeliveryPerson = preOrder.deliveryPersonId === session.user.id;

    if (!isAdmin && !isDeliveryPerson) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Pedido do cliente aguardando resposta só sai daí por Aceitar/Recusar (POST /api/pre-orders/[id]/respond);
    // recusado ou cancelado não reabre
    if (isAwaitingApproval(preOrder)) {
      return NextResponse.json({ error: AWAITING_MESSAGE, code: 'AWAITING_APPROVAL' }, { status: 409 });
    }
    if (isClosedOnline(preOrder)) {
      return NextResponse.json({ error: CLOSED_MESSAGE, code: 'ORDER_CLOSED' }, { status: 409 });
    }

    // Desfazer: só vale se ninguém mexeu na etapa desde então, e não manda outro WhatsApp ao cliente
    const undoing = body.undoFrom !== undefined;
    if (undoing && body.undoFrom !== preOrder.deliveryStatus) {
      return NextResponse.json({ error: 'Este pedido já mudou de etapa em outro lugar. Nada foi desfeito.', code: 'STAGE_CHANGED' }, { status: 409 });
    }

    const updateData: any = {};
    const trackingData: any = {};

    // Atualizar status
    if (body.status) {
      const validStatuses = ['pending', 'preparing', 'ready', 'out_for_delivery', 'in_transit', 'delivered', 'cancelled'];
      if (!validStatuses.includes(body.status)) {
        return NextResponse.json(
          { error: 'Invalid status' },
          { status: 400 }
        );
      }

      updateData.deliveryStatus = body.status;
      trackingData.status = body.status;

      // Atualizar timestamps baseado no status
      if (body.status === 'out_for_delivery' && !preOrder.deliveryStartedAt) {
        updateData.deliveryStartedAt = new Date();
      }
      if (body.status === 'delivered') {
        updateData.deliveredAt = new Date();
      }
      // O horário marcado pelo clique desfeito não vale: a próxima saída ou entrega grava o dela
      if (undoing && body.undoFrom === 'delivered') updateData.deliveredAt = null;
      if (undoing && body.undoFrom === 'out_for_delivery') updateData.deliveryStartedAt = null;
    }

    // Atualizar localização GPS
    if (body.latitude !== undefined && body.longitude !== undefined) {
      // Validar coordenadas
      const lat = parseFloat(body.latitude);
      const lng = parseFloat(body.longitude);

      if (isNaN(lat) || isNaN(lng)) {
        return NextResponse.json(
          { error: 'Invalid coordinates' },
          { status: 400 }
        );
      }

      if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return NextResponse.json(
          { error: 'Coordinates out of range' },
          { status: 400 }
        );
      }

      trackingData.latitude = lat;
      trackingData.longitude = lng;
    }

    // Atualizar tempo estimado de entrega
    if (body.estimatedDeliveryTime) {
      updateData.estimatedDeliveryTime = new Date(body.estimatedDeliveryTime);
    }

    // Notas do entregador
    if (body.notes !== undefined) {
      trackingData.notes = body.notes;
    }

    // Atualizar pré-pedido e criar registro de tracking em uma transação
    const result = await prisma.$transaction(async (tx) => {
      // Cancelar devolve a reserva de estoque; reabrir um cancelado reserva de novo
      // (sem saldo, o pedido continua cancelado).
      if (updateData.deliveryStatus === 'cancelled' && preOrder.deliveryStatus !== 'cancelled') {
        await releasePreOrderReservation(tx, preOrderId);
      } else if (
        updateData.deliveryStatus &&
        updateData.deliveryStatus !== 'cancelled' &&
        preOrder.deliveryStatus === 'cancelled'
      ) {
        const claimed = await tx.preOrder.updateMany({
          where: { id: preOrderId, stockReserved: false },
          data: { stockReserved: true },
        });
        if (claimed.count > 0) {
          const items = await tx.preOrderItem.findMany({
            where: { preOrderId },
            select: { productId: true, quantity: true },
          });
          await reserveStockForItems(tx, items);
        }
      }

      // Atualizar pré-pedido se houver mudanças
      if (Object.keys(updateData).length > 0) {
        await tx.preOrder.update({
          where: { id: preOrderId },
          data: updateData
        });
      }

      // Criar registro de tracking se houver dados de localização ou status
      if (Object.keys(trackingData).length > 0) {
        trackingData.preOrderId = preOrderId;
        trackingData.timestamp = new Date();
        
        // Se não tiver status no tracking, usar o status atual
        if (!trackingData.status) {
          trackingData.status = preOrder.deliveryStatus;
        }

        await tx.deliveryTracking.create({
          data: trackingData
        });
      }

      // Retornar pré-pedido atualizado
      return await tx.preOrder.findUnique({
        where: { id: preOrderId },
        include: {
          customer: {
            select: {
              id: true,
              name: true,
              phone: true,
              address: true
            }
          },
          deliveryPerson: {
            select: {
              id: true,
              name: true,
              email: true
            }
          },
          tracking: {
            orderBy: {
              timestamp: 'desc'
            },
            take: 1
          }
        }
      });
    });

    // Só avisa o cliente quando algo que ele vê mudou: a posição do entregador chega a cada poucos
    // segundos e não entra aqui (gastaria a cota de mensagens à toa).
    if (updateData.deliveryStatus || updateData.estimatedDeliveryTime) {
      await publishToCustomer(result?.customer?.id, 'pre-order.updated', { id: preOrderId });
    }

    // Avisa o cliente pelo WhatsApp (se o operador marcou) só quando a etapa de fato mudou:
    // repetir a mesma etapa não manda mensagem de novo. Falha no envio não desfaz a mudança.
    // (saiu para entrega → em trânsito é a mesma mensagem)
    const event = updateData.deliveryStatus ? eventOfStatus(updateData.deliveryStatus) : null;
    const notify = !undoing && event !== null && event !== eventOfStatus(preOrder.deliveryStatus);
    const customerNotice = event && notify ? await notifyOrderEvent(preOrderId, event) : null;

    return NextResponse.json({ ...result, customerNotice });
  } catch (error) {
    if (error instanceof StockShortError) {
      return NextResponse.json({ error: error.message, code: 'OUT_OF_STOCK', products: error.shortages }, { status: 409 });
    }
    console.error('Error updating delivery:', error);
    return NextResponse.json(
      { error: 'Failed to update delivery' },
      { status: 500 }
    );
  }
}

