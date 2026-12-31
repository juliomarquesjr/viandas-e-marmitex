import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatAge, timeNoteOf, type PreOrder } from '../app/admin/pre-orders/lib/preOrderView';
import { actionsFor } from '../app/admin/pre-orders/lib/stageActions';

const now = new Date('2026-12-31T15:00:00Z');
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
const order = (data: Partial<PreOrder>) =>
  ({ id: 'x', items: [], createdAt: ago(80), deliveryStatus: 'pending', source: 'admin', approval: null, ...data }) as unknown as PreOrder;

describe('tempo mostrado em cada pedido', () => {
  it('conta em dias o que passou de dois dias', () => {
    assert.equal(formatAge(ago(3 * 24 * 60 + 5), now), 'há 3 dias');
    assert.match(formatAge(ago(47 * 60), now), /^há 47h/);
  });
  it('usa o horário que interessa na etapa', () => {
    const delivered = order({ deliveryStatus: 'delivered', deliveredAt: ago(24) });
    assert.equal(timeNoteOf(delivered, now), 'entregue há 24 min');
    assert.equal(timeNoteOf(delivered, now, true), 'há 24 min');
    assert.equal(timeNoteOf(order({ deliveryStatus: 'out_for_delivery', deliveryStartedAt: ago(9) }), now), 'saiu há 9 min');
    assert.match(timeNoteOf(order({ source: 'online', approval: 'accepted', estimatedDeliveryTime: now.toISOString() } as Partial<PreOrder>), now), /^previsão \d\d:\d\d$/);
  });
});

describe('botões de cada etapa', () => {
  const labels = (data: Partial<PreOrder>) => actionsFor(order(data)).map((action) => action.short);
  it('o dinheiro só entra em A cobrar', () => {
    assert.deepEqual(labels({ deliveryStatus: 'pending' }), ['Enviar à cozinha']);
    assert.deepEqual(labels({ deliveryStatus: 'preparing' }).sort(), ['Entrega', 'Retirada']);
    assert.deepEqual(labels({ deliveryStatus: 'ready' }), ['Retirado']);
    assert.deepEqual(labels({ deliveryStatus: 'out_for_delivery' }), ['Entregue']);
    assert.deepEqual(labels({ deliveryStatus: 'delivered' }), ['Receber']);
  });
  it('só reabre o que o próprio operador cancelou', () => {
    assert.deepEqual(labels({ deliveryStatus: 'cancelled' }), ['Reabrir']);
    assert.deepEqual(labels({ deliveryStatus: 'cancelled', source: 'online', approval: 'rejected' } as Partial<PreOrder>), []);
  });
});
