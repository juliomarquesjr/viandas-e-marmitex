import { CheckCircle2, Printer, RotateCcw, Store, Truck, Wallet, type LucideIcon } from "lucide-react";
import { fulfillmentOf, isClosedOnline, stageOf, type PreOrder } from "./preOrderView";

export type StageAction = {
  kind: "status" | "receive";
  /** O status que o servidor recebe; só existe em `status`. */
  next?: string;
  /** Texto por extenso: dica do botão e painel do pedido. */
  label: string;
  /** Texto do botão na linha da tabela e no cartão do quadro. */
  short: string;
  icon: LucideIcon;
};

const TO_KITCHEN: StageAction = { kind: "status", next: "preparing", label: "Enviar para a cozinha", short: "Enviar à cozinha", icon: Printer };
const TO_DELIVERY: StageAction = { kind: "status", next: "out_for_delivery", label: "Despachar para entrega", short: "Entrega", icon: Truck };
const TO_PICKUP: StageAction = { kind: "status", next: "ready", label: "Despachar para retirada", short: "Retirada", icon: Store };
const PICKED_UP: StageAction = { kind: "status", next: "delivered", label: "Marcar como retirado", short: "Retirado", icon: CheckCircle2 };
const DELIVERED: StageAction = { kind: "status", next: "delivered", label: "Marcar como entregue", short: "Entregue", icon: CheckCircle2 };
const RECEIVE: StageAction = { kind: "receive", label: "Receber", short: "Receber", icon: Wallet };
const REOPEN: StageAction = { kind: "status", next: "pending", label: "Reabrir pedido", short: "Reabrir", icon: RotateCcw };

/**
 * As ações que fazem o pedido andar, na ordem em que aparecem.
 *
 * O dinheiro entra num lugar só: a etapa "A cobrar". Todas as etapas anteriores
 * apenas empurram o pedido — a produção despacha (rota ou balcão), a retirada
 * marca que o cliente levou, a rota marca que chegou. Assim não existe um botão
 * de cobrança no meio do caminho, e o pedido nunca fica entregue sem passar
 * pela fila de cobrança. Quando a modalidade é desconhecida (o caso comum,
 * porque o schema não a registra), a tela oferece as duas saídas da produção em
 * vez de adivinhar qual delas o operador queria.
 *
 * Pedido aguardando aprovação não entra aqui: quem responde é OrderResponseButtons.
 */
export function actionsFor(preOrder: PreOrder): StageAction[] {
  switch (stageOf(preOrder)) {
    case "fila":
      return [TO_KITCHEN];
    case "producao":
      return fulfillmentOf(preOrder) === "pickup" ? [TO_DELIVERY, TO_PICKUP] : [TO_PICKUP, TO_DELIVERY];
    case "pronto":
      return [PICKED_UP];
    case "rota":
      return [DELIVERED];
    case "cobrar":
      return [RECEIVE];
    case "cancelado":
      // Recusado pelo operador ou cancelado pelo cliente: o cliente já soube do desfecho.
      return isClosedOnline(preOrder) ? [] : [REOPEN];
    default:
      return [];
  }
}
