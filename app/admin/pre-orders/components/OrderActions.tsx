"use client";

import { OrderResponseButtons } from "@/app/admin/components/online-orders/OrderResponse";
import { cn } from "@/lib/utils";
import { actionsFor, type StageAction } from "../lib/stageActions";
import { describeItems, isAwaiting, isExpiredAwaiting, type PreOrder } from "../lib/preOrderView";

/** O que a tabela e o quadro precisam para agir num pedido sem abri-lo. */
export interface OrderHandlers {
  now: Date;
  selectedId: string | null;
  /** Pedido cuja etapa está sendo gravada: os botões dele esperam. */
  busyId: string | null;
  onOpen: (preOrder: PreOrder) => void;
  onAdvance: (preOrder: PreOrder, nextStatus: string) => void;
  onReceive: (preOrder: PreOrder) => void;
  onResponded: () => void;
}

/** Receber é o único botão cheio: os demais empurram o pedido e não disputam a atenção com o dinheiro. */
export function StageActionButton({
  action,
  disabled,
  onClick,
  className,
  children,
}: {
  action: StageAction;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const receive = action.kind === "receive";
  return (
    <button
      type="button"
      title={action.label}
      disabled={disabled}
      onClick={onClick}
      style={receive ? { background: "var(--state-cobrar-solid)", color: "var(--state-cobrar-on)" } : undefined}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border text-[12.5px] font-semibold transition",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)] focus-visible:ring-offset-1 disabled:opacity-50",
        receive
          ? "border-transparent hover:brightness-110"
          : "border-primary/30 bg-primary/10 text-[color:var(--accent-foreground)] hover:bg-primary/20",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function OrderActions({ preOrder, handlers, fill }: { preOrder: PreOrder; handlers: OrderHandlers; fill?: boolean }) {
  if (isAwaiting(preOrder)) {
    return (
      <OrderResponseButtons
        orderId={preOrder.id}
        customerName={preOrder.customer?.name}
        summary={describeItems(preOrder.items, 6)}
        totalCents={preOrder.totalCents}
        expired={isExpiredAwaiting(preOrder, handlers.now)}
        onResponded={handlers.onResponded}
        className={cn(
          "gap-1.5 [&>button]:h-9 [&>button]:min-h-9 [&>button]:gap-1 [&>button]:px-2.5 [&>button]:text-[12.5px]",
          fill && "[&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-1 [&_svg]:hidden",
        )}
      />
    );
  }

  const who = preOrder.customer?.name ?? "Venda avulsa";
  return (
    <div className="flex gap-1.5">
      {actionsFor(preOrder).map((action) => (
        <StageActionButton
          key={action.label}
          action={action}
          disabled={handlers.busyId === preOrder.id}
          onClick={() => (action.kind === "receive" ? handlers.onReceive(preOrder) : handlers.onAdvance(preOrder, action.next!))}
          className={cn("h-9", fill ? "min-w-0 flex-1 px-0.5" : "px-2.5")}
        >
          {action.short}
          <span className="sr-only">: {who}</span>
        </StageActionButton>
      ))}
    </div>
  );
}
