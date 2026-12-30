/**
 * Preço e totais de uma venda, calculados no servidor.
 *
 * O preço vem sempre do cadastro. O valor que a tela mandou só serve para
 * perceber que o preço mudou depois que o operador montou o carrinho: nesse
 * caso a venda é recusada, para o cliente não pagar um valor e o sistema
 * gravar outro.
 */
import { isWeightBasedProduct, roundWeightKg, validateWeightKg, weightPriceCents } from '@/lib/weight';

/** Formas de pagamento de uma venda. Pagamento de ficha tem rota própria. */
export const SALE_PAYMENT_METHODS = ['cash', 'credit', 'debit', 'pix', 'invoice'] as const;
export type SalePaymentMethod = (typeof SALE_PAYMENT_METHODS)[number];

export const ORDER_STATUSES = ['pending', 'confirmed', 'preparing', 'ready', 'delivered', 'cancelled'] as const;

/** Teto de sanidade por linha e por venda (R$ 1.000.000,00), longe do limite do campo no banco. */
const MAX_QUANTITY = 10_000;
const MAX_TOTAL_CENTS = 100_000_000;

export type PricedProduct = {
  id: string;
  name: string;
  priceCents: number;
  pricePerKgCents: number | null;
};

export type SaleItem = { productId: string; quantity: number; priceCents: number; weightKg: number | null };
export type PriceChange = { productId: string; name: string; priceCents: number };

export type PricedSale =
  | { error: string; priceChanges?: PriceChange[] }
  | { items: SaleItem[]; subtotalCents: number };

export function isSalePaymentMethod(value: unknown): value is SalePaymentMethod {
  return (SALE_PAYMENT_METHODS as readonly unknown[]).includes(value);
}

/** Centavos: inteiro, zero ou mais. Ausente vale zero; qualquer outra coisa é inválida (null). */
export function parseCents(value: unknown): number | null {
  if (value === undefined || value === null) return 0;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_TOTAL_CENTS) return null;
  return value;
}

export function priceSaleItems(rawItems: unknown, products: Map<string, PricedProduct>): PricedSale {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: 'A venda precisa ter pelo menos um item.' };
  }

  const items: SaleItem[] = [];
  const changes = new Map<string, PriceChange>();
  let subtotalCents = 0;

  for (const raw of rawItems) {
    const product = products.get(raw?.productId);
    if (!product) return { error: 'Um dos produtos não existe mais no cadastro.' };

    const quantity = raw.quantity;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      return { error: `Quantidade inválida para "${product.name}".` };
    }

    let priceCents = product.priceCents;
    let weightKg: number | null = null;
    const hasWeight = raw.weightKg !== undefined && raw.weightKg !== null;

    if (isWeightBasedProduct(product) && (hasWeight || priceCents <= 0)) {
      weightKg = roundWeightKg(Number(raw.weightKg ?? 0));
      const weightError = validateWeightKg(weightKg);
      if (weightError) return { error: `"${product.name}" é vendido por quilo: informe o peso do item.` };
      priceCents = weightPriceCents(product.pricePerKgCents ?? 0, weightKg);
    }

    // No item por quilo a tela e o servidor podem divergir 1 centavo no arredondamento
    const tolerance = weightKg === null ? 0 : 1;
    if (typeof raw.priceCents !== 'number' || Math.abs(raw.priceCents - priceCents) > tolerance) {
      changes.set(product.id, {
        productId: product.id,
        name: product.name,
        priceCents: weightKg === null ? product.priceCents : (product.pricePerKgCents ?? 0),
      });
    }

    subtotalCents += priceCents * quantity;
    items.push({ productId: product.id, quantity, priceCents, weightKg });
  }

  if (changes.size > 0) {
    const priceChanges = [...changes.values()];
    return {
      error: `O preço mudou no cadastro: ${priceChanges.map((c) => c.name).join(', ')}. Confira o novo total e finalize de novo.`,
      priceChanges,
    };
  }
  if (subtotalCents > MAX_TOTAL_CENTS) return { error: 'Valor da venda acima do permitido.' };
  return { items, subtotalCents };
}

/**
 * Desconto e taxa de entrega. O desconto nunca passa do subtotal, então o total
 * nunca fica negativo. A diferença de 1 centavo por linha (arredondamento do
 * peso em um desconto de 100%) é só ajustada.
 */
export function saleTotals(
  subtotalCents: number,
  rawDiscount: unknown,
  rawDeliveryFee: unknown,
  lineCount: number
): { error: string } | { discountCents: number; deliveryFeeCents: number; totalCents: number } {
  const discount = parseCents(rawDiscount);
  const deliveryFeeCents = parseCents(rawDeliveryFee);
  if (discount === null) return { error: 'Desconto inválido.' };
  if (deliveryFeeCents === null) return { error: 'Taxa de entrega inválida.' };
  if (discount > subtotalCents + lineCount) {
    return { error: 'O desconto não pode ser maior que o valor dos itens.' };
  }
  const discountCents = Math.min(discount, subtotalCents);
  return { discountCents, deliveryFeeCents, totalCents: subtotalCents - discountCents + deliveryFeeCents };
}
