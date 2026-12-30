import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSalePaymentMethod, priceSaleItems, saleTotals, type PricedProduct } from '../lib/sales/pricing';

const products = new Map<string, PricedProduct>([
  ['un', { id: 'un', name: 'Marmita', priceCents: 2000, pricePerKgCents: null }],
  ['kg', { id: 'kg', name: 'Buffet', priceCents: 0, pricePerKgCents: 6990 }],
]);
const price = (item: object) => priceSaleItems([item], products) as any;

test('usa o preço do cadastro', () => {
  assert.equal(price({ productId: 'un', quantity: 3, priceCents: 2000 }).subtotalCents, 6000);
  const kg = price({ productId: 'kg', quantity: 1, priceCents: 2447, weightKg: 0.35 });
  assert.deepEqual([kg.subtotalCents, kg.items[0].weightKg], [2447, 0.35]);
});

test('preço diferente do cadastro é recusado e devolve o preço atual', () => {
  assert.deepEqual(price({ productId: 'un', quantity: 1, priceCents: 1 }).priceChanges, [
    { productId: 'un', name: 'Marmita', priceCents: 2000 },
  ]);
  assert.equal(price({ productId: 'kg', quantity: 1, priceCents: 10, weightKg: 0.35 }).priceChanges[0].priceCents, 6990);
  assert.ok(price({ productId: 'un', quantity: 1 }).priceChanges);
});

test('quantidade, peso e produto inválidos são recusados', () => {
  for (const quantity of [0, -1, 1.5, '2', undefined, 1e9]) {
    assert.ok(price({ productId: 'un', quantity, priceCents: 2000 }).error, String(quantity));
  }
  assert.ok(price({ productId: 'kg', quantity: 1, priceCents: 0 }).error);
  assert.ok(price({ productId: 'kg', quantity: 1, priceCents: 0, weightKg: -1 }).error);
  assert.ok(price({ productId: 'nao-existe', quantity: 1, priceCents: 1 }).error);
  assert.ok((priceSaleItems([], products) as any).error);
});

test('desconto nunca deixa o total negativo', () => {
  assert.deepEqual(saleTotals(2000, 500, 300, 1), { discountCents: 500, deliveryFeeCents: 300, totalCents: 1800 });
  assert.equal((saleTotals(2000, 2001, 0, 1) as any).totalCents, 0); // 1 centavo de arredondamento
  for (const bad of [2500, -1, 1.5, '10', NaN]) assert.ok('error' in saleTotals(2000, bad, 0, 1), String(bad));
  assert.ok('error' in saleTotals(2000, 0, -100, 1));
});

test('pagamento de ficha não entra pela rota de venda', () => {
  assert.equal(isSalePaymentMethod('pix'), true);
  assert.equal(isSalePaymentMethod('ficha_payment'), false);
  assert.equal(isSalePaymentMethod(undefined), false);
});
