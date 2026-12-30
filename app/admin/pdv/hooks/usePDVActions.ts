import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import type { CartItem, Customer } from "../types";
import { todaySP } from "@/lib/date-range";

interface UsePDVActionsProps {
  cart: CartItem[];
  subtotal: number;
  discountAmount: number;
  total: number;
  selectedCustomer: Customer | null;
  session: any;
  fetchProducts: () => Promise<void>;
  setCart: Dispatch<SetStateAction<CartItem[]>>;
  showErrorToast: (message: string) => void;
  clearCart: () => void;
  resetDiscount: () => void;
  setDiscountOpen: (open: boolean) => void;
  onReset: () => void;
  playBeepSound: () => void;
}

export function usePDVActions({
  cart,
  subtotal,
  discountAmount,
  total,
  selectedCustomer,
  session,
  fetchProducts,
  setCart,
  showErrorToast,
  clearCart,
  resetDiscount,
  setDiscountOpen,
  onReset,
  playBeepSound,
}: UsePDVActionsProps) {
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [isReceiptModalOpen, setReceiptModalOpen] = useState(false);
  const [isPaymentOpen, setPaymentOpen] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<string | null>(null);
  const [cashReceived, setCashReceived] = useState<string>("");
  const [change, setChange] = useState<number>(0);
  const [isNewSaleConfirmOpen, setNewSaleConfirmOpen] = useState(false);
  const [isDateModalOpen, setDateModalOpen] = useState(false);
  const [customSaleDate, setCustomSaleDate] = useState<string>("");

  const getTodayDate = useCallback(() => {
    return todaySP();
  }, []);

  const formatDisplayDate = useCallback((dateStr: string) => {
    if (!dateStr) return "Hoje";
    const [year, month, day] = dateStr.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    return date.toLocaleDateString("pt-BR");
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }, []);

  const resetPDVAndRefreshProducts = useCallback(async () => {
    clearCart();
    setSelectedPayment(null);
    setPaymentOpen(false);
    setDiscountOpen(false);
    setCashReceived("");
    setChange(0);
    setCustomSaleDate("");
    setLastOrderId(null);
    setReceiptModalOpen(false);
    resetDiscount();

    await fetchProducts();

    onReset();
  }, [clearCart, resetDiscount, setDiscountOpen, fetchProducts, onReset]);

  const finalizeSale = useCallback(async () => {
    setIsFinalizing(true);
    let saleSuccess = false;
    let createdOrderId: string | null = null;

    try {
      const items = cart.map((item) => ({
        productId: item.id,
        quantity: item.qty,
        priceCents: Math.round(item.price * 100),
        weightKg: item.weightKg || undefined,
      }));

      const subtotalCents = Math.round(subtotal * 100);
      const discountCents = Math.round(discountAmount * 100);
      const totalCents = Math.round(total * 100);

      const paymentMethodMap: { [key: string]: string } = {
        Dinheiro: "cash",
        "Cartão Crédito": "credit",
        "Cartão Débito": "debit",
        PIX: "pix",
        "Ficha do Cliente": "invoice",
      };

      const paymentData: any = {
        customerId: selectedCustomer?.id || null,
        items,
        subtotalCents,
        discountCents,
        totalCents,
        paymentMethod: selectedPayment
          ? paymentMethodMap[selectedPayment] || null
          : null,
      };

      if (selectedPayment === "Dinheiro" && cashReceived) {
        paymentData.cashReceivedCents = Math.round(
          parseFloat(cashReceived) * 100
        );
        paymentData.changeCents = Math.round(change * 100);
      }

      if (session?.user?.role === "admin" && customSaleDate) {
        paymentData.customSaleDate = customSaleDate;
      }

      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(paymentData),
      });

      if (!response.ok) {
        // A venda foi recusada: o carrinho fica na tela para o operador corrigir e tentar de novo
        const failure = await response.json().catch(() => null);
        if (failure?.code === "PRICE_CHANGED") {
          const prices = new Map<string, number>(
            failure.products.map((p: { productId: string; priceCents: number }) => [p.productId, p.priceCents])
          );
          setCart((prev) =>
            prev.map((item) => {
              const cents = prices.get(item.id);
              if (cents === undefined) return item;
              // No item por quilo o servidor devolve o preço do quilo
              return { ...item, price: (cents / 100) * (item.weightKg ?? 1) };
            })
          );
        }
        showErrorToast(failure?.error || "Não foi possível registrar a venda.");
        setPaymentOpen(false);
        await fetchProducts();
        setIsFinalizing(false);
        return;
      }

      const createdOrder = await response.json();
      createdOrderId = createdOrder.id;
      saleSuccess = true;
    } catch (error) {
      console.error("Error creating order:", error);
      // Sem resposta do servidor não dá para saber se a venda entrou: não limpa o carrinho nem repete sozinho
      showErrorToast("Sem confirmação do servidor. Confira em Vendas se ela foi registrada antes de tentar de novo.");
      setPaymentOpen(false);
      setIsFinalizing(false);
      return;
    }

    await resetPDVAndRefreshProducts();

    setIsFinalizing(false);

    if (saleSuccess && createdOrderId) {
      playBeepSound();
      setLastOrderId(createdOrderId);
      setReceiptModalOpen(true);
      console.log("Venda finalizada com sucesso!");
    }
  }, [
    cart,
    subtotal,
    discountAmount,
    total,
    selectedCustomer,
    selectedPayment,
    cashReceived,
    change,
    resetPDVAndRefreshProducts,
    setCart,
    showErrorToast,
    fetchProducts,
    playBeepSound,
    session?.user?.role,
    customSaleDate,
  ]);

  const handleFinalizePayment = useCallback(() => {
    if (!selectedPayment || cart.length === 0) return;
    if (selectedPayment === "Ficha do Cliente" && !selectedCustomer) return;
    finalizeSale();
  }, [selectedPayment, cart.length, selectedCustomer, finalizeSale]);

  return {
    isFinalizing,
    lastOrderId,
    isReceiptModalOpen,
    setReceiptModalOpen,
    isPaymentOpen,
    setPaymentOpen,
    selectedPayment,
    setSelectedPayment,
    cashReceived,
    setCashReceived,
    change,
    setChange,
    isNewSaleConfirmOpen,
    setNewSaleConfirmOpen,
    isDateModalOpen,
    setDateModalOpen,
    customSaleDate,
    setCustomSaleDate,
    getTodayDate,
    formatDisplayDate,
    toggleFullscreen,
    resetPDVAndRefreshProducts,
    finalizeSale,
    handleFinalizePayment,
  };
}
