"use client";

import { EmptyState } from "@/app/admin/components/data-display/EmptyState";
import { OrderResponseButtons } from "@/app/admin/components/online-orders/OrderResponse";
import { Button } from "@/app/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Ban,
  CheckCircle2,
  Hourglass,
  MapPin,
  MoreVertical,
  Pencil,
  Printer,
  Receipt,
  RotateCcw,
  Scale,
  StickyNote,
  Store,
  Trash2,
  Truck,
  Wallet,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  AWAITING_HINT,
  formatCurrency,
  formatDateTime,
  formatTime,
  describeItems,
  formatWhen,
  fulfillmentOf,
  initialsOf,
  isAwaiting,
  isClosedOnline,
  isExpiredAwaiting,
  isOnline,
  stageOf,
  stageVars,
  weightOf,
  type Fulfillment,
  type PreOrder,
} from "../lib/preOrderView";
import { CustomerNoticeSwitch } from "./CustomerNoticeSwitch";
import { AwaitingWait, OnlineBadge } from "./OnlineBadge";
import { PreOrderTimeline } from "./PreOrderTimeline";
import { StagePicker } from "./StagePicker";
import { ThermalTicket } from "./ThermalTicket";

const CLOSED_HINT = "Pedido encerrado";

type Action =
  | { kind: "status"; next: string; label: string; icon: typeof Truck }
  | { kind: "receive"; label: string; icon: typeof Truck };

/**
 * As ações que fazem o pedido andar.
 *
 * O dinheiro entra num lugar só: a etapa "A cobrar". Todas as etapas anteriores
 * apenas empurram o pedido — a produção despacha (rota ou balcão), a retirada
 * marca que o cliente levou, a rota marca que chegou. Assim não existe um botão
 * de cobrança no meio do caminho, e o pedido nunca fica entregue sem passar
 * pela fila de cobrança. Quando a modalidade é desconhecida (o caso comum,
 * porque o schema não a registra), a tela oferece as duas saídas da produção em
 * vez de adivinhar qual delas o operador queria.
 */
function actionsFor(preOrder: PreOrder): { primary: Action | null; secondary: Action | null } {
  const stage = stageOf(preOrder);
  const fulfillment = fulfillmentOf(preOrder);

  const receive: Action = { kind: "receive", label: "Receber", icon: Wallet };
  const toDelivery: Action = {
    kind: "status",
    next: "out_for_delivery",
    label: "Despachar para entrega",
    icon: Truck,
  };
  const toPickup: Action = {
    kind: "status",
    next: "ready",
    label: "Despachar para retirada",
    icon: Store,
  };

  switch (stage) {
    case "fila":
      return {
        primary: { kind: "status", next: "preparing", label: "Enviar para a cozinha", icon: Printer },
        secondary: null,
      };
    case "producao":
      return fulfillment === "pickup"
        ? { primary: toPickup, secondary: toDelivery }
        : { primary: toDelivery, secondary: toPickup };
    case "pronto":
      return {
        primary: { kind: "status", next: "delivered", label: "Marcar como retirado", icon: CheckCircle2 },
        secondary: null,
      };
    case "rota":
      return {
        primary: { kind: "status", next: "delivered", label: "Marcar como entregue", icon: CheckCircle2 },
        secondary: null,
      };
    case "cobrar":
      return { primary: receive, secondary: null };
    default:
      return { primary: null, secondary: null };
  }
}

interface PreOrderDossierProps {
  preOrder: PreOrder;
  now: Date;
  advancing: boolean;
  /** Abre o Terminal de recebimento. O dinheiro não entra por aqui. */
  onStartReceive: () => void;
  onAdvance: (nextStatus: string) => void;
  onPrint: () => void;
  onEdit: () => void;
  onCancel: () => void;
  onTrack: () => void;
  onDelete: () => void;
  /** Depois de aceitar ou recusar: a lista precisa ser recarregada. */
  onResponded: () => void;
  /** Liga ou desliga o aviso ao cliente pelo WhatsApp; devolve se a escolha foi gravada. */
  onNotifyChange: (notify: boolean) => Promise<boolean>;
}

type Tab = "itens" | "historico" | "entrega";

export function PreOrderDossier({
  preOrder,
  now,
  advancing,
  onStartReceive,
  onAdvance,
  onPrint,
  onEdit,
  onCancel,
  onTrack,
  onDelete,
  onResponded,
  onNotifyChange,
}: PreOrderDossierProps) {
  const [tab, setTab] = useState<Tab>("itens");
  const [notify, setNotify] = useState(Boolean(preOrder.notifyCustomer));
  const [savingNotify, setSavingNotify] = useState(false);
  useEffect(() => setNotify(Boolean(preOrder.notifyCustomer)), [preOrder.notifyCustomer]);
  const stage = stageOf(preOrder);
  const fulfillment = fulfillmentOf(preOrder);
  const { primary, secondary } = actionsFor(preOrder);
  const cancelled = stage === "cancelado";
  const due = stage === "cobrar";
  const awaiting = isAwaiting(preOrder);
  const expired = isExpiredAwaiting(preOrder, now);
  const closedOnline = isClosedOnline(preOrder);
  // Por que Editar está desligado: o botão aponta para este texto (aria-describedby).
  const lockHintId = `dossier-lock-hint-${preOrder.id}`;
  const editHint = awaiting ? AWAITING_HINT : closedOnline ? CLOSED_HINT : null;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-[color:var(--background)]" style={stageVars(stage)}>
      <header
        className={cn(
          "flex flex-wrap items-start gap-x-3.5 gap-y-2 border-b border-[color:var(--border)] bg-[color:var(--card)] px-4",
          "py-3",
        )}
      >
        <span
          aria-hidden="true"
          className="flex h-11 w-11 flex-none items-center justify-center rounded-[14px] text-[15px] font-bold"
          style={{ background: "var(--st-bg)", color: "var(--st-fg)" }}
        >
          {preOrder.customer ? initialsOf(preOrder.customer.name) : "—"}
        </span>

        <div className="min-w-[190px] flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="min-w-0 truncate text-lg font-bold tracking-tight text-[color:var(--foreground)]">
              {preOrder.customer?.name ?? "Venda avulsa"}
            </h2>
            {isOnline(preOrder) && <OnlineBadge className="text-xs" />}
          </div>

          <p className="mt-1.5 truncate font-mono text-xs text-[color:var(--muted-foreground-strong)]">
            {[
              preOrder.customer?.phone,
              `#${preOrder.id.slice(-4).toUpperCase()}`,
              `anotado ${formatWhen(preOrder.createdAt, now)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>

          {/* A observação sobe para o cabeçalho: é instrução de entrega, não histórico.
              No pedido que o cliente escreveu e ainda espera resposta, ela é o
              que decide aceitar ou recusar, então ganha rótulo e peso. */}
          {preOrder.notes?.trim() && (
            <p
              className={cn(
                "mt-2 flex items-start gap-2 rounded-lg border border-l-[3px] border-[color:var(--border)] bg-[color:var(--muted)] px-3 py-2 leading-snug text-[color:var(--foreground)]",
                awaiting ? "text-[14px] font-medium" : "text-[12.5px]",
              )}
              style={{ borderLeftColor: "var(--state-pronto)" }}
            >
              <StickyNote
                className="mt-0.5 h-3.5 w-3.5 flex-none text-[color:var(--muted-foreground-strong)]"
                aria-hidden="true"
              />
              <span className="min-w-0 break-words">
                {isOnline(preOrder) && (
                  <span className="mb-0.5 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[color:var(--muted-foreground-strong)]">
                    O cliente escreveu
                  </span>
                )}
                {preOrder.notes}
              </span>
            </p>
          )}
        </div>

        {/* Etapa e modalidade empilhadas, ao lado do bloco de identificação. */}
        <div className="flex flex-none flex-col items-start gap-2 self-center">
          <StagePicker stage={stage} disabled={advancing} locked={awaiting || closedOnline} onChange={onAdvance} />
          {fulfillment !== "unknown" && (
            <span className="inline-flex h-9 items-center gap-2 rounded-full border border-[color:var(--border)] px-3.5 text-[13px] font-bold text-[color:var(--muted-foreground-strong)]">
              {fulfillment === "pickup" ? <Store className="h-4 w-4" /> : <Truck className="h-4 w-4" />}
              {fulfillment === "pickup" ? "Balcão" : "Entrega"}
            </span>
          )}
        </div>

        <div className="flex-none self-center border-l border-[color:var(--border)] pl-4 text-right">
          <p
            className="whitespace-nowrap font-mono text-[26px] font-bold leading-none tracking-[-0.045em] tabular-nums"
            style={{ color: due ? "var(--state-cobrar)" : "var(--foreground)" }}
          >
            {formatCurrency(preOrder.totalCents)}
          </p>
          <p className="mt-1.5 text-[11px] text-[color:var(--muted-foreground)]">
            {due ? "a receber" : `${preOrder.items.length} item${preOrder.items.length !== 1 ? "s" : ""}`}
            {preOrder.discountCents > 0 && ` · -${formatCurrency(preOrder.discountCents)}`}
          </p>
        </div>
      </header>

      <OnlineStatusBanner preOrder={preOrder} now={now} awaiting={awaiting} expired={expired} />

      {/* Só enquanto o pedido ainda anda (da aprovação até a rota) e o cliente tem WhatsApp */}
      {preOrder.customer?.phoneIsWhatsapp && preOrder.customer.phone && ["aprovacao", "fila", "producao", "pronto", "rota"].includes(stage) && (
        <div className="border-b border-[color:var(--border)] bg-[color:var(--card)] px-5 py-2.5">
          <CustomerNoticeSwitch
            checked={notify}
            disabled={savingNotify}
            customerName={preOrder.customer.name}
            className="border-0 bg-transparent p-0"
            onChange={async (next) => {
              setNotify(next);
              setSavingNotify(true);
              const saved = await onNotifyChange(next);
              if (!saved) setNotify(!next);
              setSavingNotify(false);
            }}
          />
        </div>
      )}

      <div
        role="tablist"
        aria-label="Detalhes do pedido"
        className="flex gap-0.5 border-b border-[color:var(--border)] bg-[color:var(--card)] px-5"
      >
        <TabButton active={tab === "itens"} onClick={() => setTab("itens")}>
          Itens
        </TabButton>
        <TabButton active={tab === "historico"} onClick={() => setTab("historico")}>
          Histórico
        </TabButton>
        <TabButton active={tab === "entrega"} onClick={() => setTab("entrega")}>
          Entrega
        </TabButton>
      </div>

      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {tab === "itens" && (
          <>
            <ItemsTab preOrder={preOrder} />
          </>
        )}
        {tab === "historico" && <PreOrderTimeline preOrder={preOrder} now={now} />}
        {tab === "entrega" && (
          <DeliveryTab preOrder={preOrder} fulfillment={fulfillment} onTrack={onTrack} />
        )}
      </div>

      <footer
        className={cn(
          "flex flex-wrap items-center gap-2 border-t border-[color:var(--border)] bg-[color:var(--card)] px-4",
          "py-2.5",
        )}
      >
        {awaiting && (
          <OrderResponseButtons
            orderId={preOrder.id}
            customerName={preOrder.customer?.name}
            summary={describeItems(preOrder.items, 6)}
            totalCents={preOrder.totalCents}
            expired={expired}
            size="default"
            onResponded={onResponded}
          />
        )}
        {primary && (
          <Button
            size="lg"
            loading={advancing}
            onClick={() => (primary.kind === "receive" ? onStartReceive() : onAdvance(primary.next))}
            leftIcon={<primary.icon className="h-4 w-4" />}
            style={
              primary.kind === "receive"
                ? { background: "var(--state-cobrar-solid)", color: "var(--state-cobrar-on)" }
                : undefined
            }
          >
            {primary.label}
            {primary.kind === "receive" && (
              <span className="font-mono font-bold tabular-nums">{formatCurrency(preOrder.totalCents)}</span>
            )}
          </Button>
        )}
        {secondary && (
          <Button
            variant="outline"
            disabled={advancing}
            onClick={() => (secondary.kind === "receive" ? onStartReceive() : onAdvance(secondary.next))}
            leftIcon={<secondary.icon className="h-4 w-4" />}
          >
            {secondary.label}
          </Button>
        )}
        <Gate hint={editHint}>
          <Button
            variant="ghost"
            disabled={Boolean(editHint)}
            title={editHint ?? undefined}
            aria-describedby={editHint ? lockHintId : undefined}
            onClick={onEdit}
            leftIcon={<Pencil className="h-4 w-4" />}>
            Editar
          </Button>
        </Gate>

        {/* Cancelar existe em toda etapa: um pedido pode cair a qualquer
            momento, e cancelado é estado — não some do banco e dá para
            reabrir. Por isso fica visível, mas sem peso de ação primária.
            Pedido recusado ou cancelado pelo cliente não reabre: o cliente já
            foi avisado do desfecho. */}
        {!closedOnline && (
          <Gate hint={awaiting ? AWAITING_HINT : null}>
            <Button
              variant="ghost"
              disabled={awaiting}
              title={awaiting ? AWAITING_HINT : undefined}
              aria-describedby={awaiting ? lockHintId : undefined}
              onClick={onCancel}
              leftIcon={cancelled ? <RotateCcw className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
              className={cn(!cancelled && "text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40")}
            >
              {cancelled ? "Reabrir" : "Cancelar"}
            </Button>
          </Gate>
        )}
        {closedOnline && (
          <span id={lockHintId} className="sr-only">
            {CLOSED_HINT}
          </span>
        )}
        <OverflowMenu locked={awaiting} onPrint={onPrint} onTrack={onTrack} onDelete={onDelete} />
        {awaiting ? (
          <p
            id={lockHintId}
            className="flex w-full items-center gap-1.5 text-[12px] font-semibold leading-snug"
            style={{ color: "var(--state-pronto-fg)" }}
          >
            <Hourglass className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
            {AWAITING_HINT}. Editar, cancelar, imprimir e apagar ficam liberados depois.
          </p>
        ) : (
          <p className="ml-auto hidden w-[220px] shrink-0 text-right text-[11.5px] leading-snug text-[color:var(--muted-foreground-strong)] 2xl:block">
            {primary?.kind === "receive"
              ? "Abre o terminal de recebimento. A venda só é criada depois da sua confirmação."
              : primary
                ? "Registra o horário. Não mexe em estoque nem em caixa."
                : "Este pedido já foi encerrado."}
          </p>
        )}
      </footer>
    </div>
  );
}

/** Botão desligado precisa dizer por quê: o tooltip vai no invólucro, porque botão desabilitado não recebe o mouse. */
function Gate({ hint, children }: { hint: string | null; children: React.ReactNode }) {
  if (!hint) return <>{children}</>;
  return (
    <span title={hint} className="inline-flex">
      {children}
    </span>
  );
}

/**
 * A faixa abaixo do cabeçalho conta a situação do pedido do cliente: esperando
 * resposta, recusado (com o motivo), cancelado por ele ou aceito.
 */
function OnlineStatusBanner({
  preOrder,
  now,
  awaiting,
  expired,
}: {
  preOrder: PreOrder;
  now: Date;
  awaiting: boolean;
  expired: boolean;
}) {
  if (preOrder.source !== "online") return null;

  if (awaiting) {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[color:var(--border)] px-5 py-2.5 text-[13px]"
        style={{ background: "var(--state-pronto-bg)", color: "var(--state-pronto-fg)" }}
      >
        <Hourglass className="h-4 w-4 flex-none" aria-hidden="true" />
        <span className="font-bold">Aguardando a sua resposta</span>
        <AwaitingWait preOrder={preOrder} now={now} />
        <span className="font-medium">
          {expired
            ? "Passou do prazo: só dá para recusar, e o cliente é avisado."
            : "Aceite para entrar na fila ou recuse com um motivo."}
        </span>
      </div>
    );
  }

  if (preOrder.approval === "rejected") {
    return (
      <div
        role="status"
        className="flex items-start gap-2 border-b border-[color:var(--border)] px-5 py-2.5 text-[13px]"
        style={{ background: "var(--state-cobrar-bg)", color: "var(--state-cobrar-fg)" }}
      >
        <Ban className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
        <span className="min-w-0 break-words">
          <span className="font-bold">Pedido recusado</span>
          {preOrder.respondedAt && ` às ${formatTime(preOrder.respondedAt)}`}
          {" · "}
          Motivo: {preOrder.rejectReason?.trim() || "não informado"}
        </span>
      </div>
    );
  }

  if (preOrder.approval === "cancelled") {
    return (
      <div
        role="status"
        className="flex items-center gap-2 border-b border-[color:var(--border)] px-5 py-2.5 text-[13px]"
        style={{ background: "var(--state-cancelado-bg)", color: "var(--state-cancelado-fg)" }}
      >
        <Ban className="h-4 w-4 flex-none" aria-hidden="true" />
        <span className="font-bold">O cliente cancelou este pedido.</span>
      </div>
    );
  }

  if (preOrder.approval === "accepted" && preOrder.respondedAt) {
    return (
      <div
        role="status"
        className="flex items-center gap-2 border-b border-[color:var(--border)] px-5 py-2.5 text-[13px]"
        style={{ background: "var(--state-producao-bg)", color: "var(--state-producao-fg)" }}
      >
        <CheckCircle2 className="h-4 w-4 flex-none" aria-hidden="true" />
        <span className="font-bold">Pedido aceito às {formatTime(preOrder.respondedAt)}</span>
        {preOrder.estimatedDeliveryTime && <span>· previsão {formatTime(preOrder.estimatedDeliveryTime)}</span>}
      </div>
    );
  }

  return null;
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "border-b-2 px-3.5 py-2.5 text-[13px] font-semibold transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--ring)]",
        active
          ? "border-[color:var(--primary)] text-[color:var(--accent-foreground)]"
          : "border-transparent text-[color:var(--muted-foreground-strong)] hover:text-[color:var(--foreground)]",
      )}
    >
      {children}
    </button>
  );
}

/**
 * A leitura de conferência dos itens. É outra coisa que o cupom da terceira
 * coluna: lá é a prévia de impressão, aqui é a tabela para bater quantidade,
 * unitário e total antes de fechar.
 */
function ItemsTab({ preOrder }: { preOrder: PreOrder }) {
  return (
    <div className="max-w-2xl overflow-x-auto rounded-xl border border-[color:var(--border)]">
      <table className="w-full min-w-[500px] border-collapse text-sm">
        <thead>
          <tr className="bg-[color:var(--muted)] text-[10.5px] uppercase tracking-[0.08em] text-[color:var(--muted-foreground-strong)]">
            <th className="px-4 py-2.5 text-left font-bold">Produto</th>
            <th className="px-4 py-2.5 text-right font-bold">Qtd</th>
            <th className="px-4 py-2.5 text-right font-bold">Unitário</th>
            <th className="px-4 py-2.5 text-right font-bold">Total</th>
          </tr>
        </thead>
        <tbody>
          {preOrder.items.map((item) => {
            const weight = weightOf(item);
            const total = item.priceCents * (weight !== null ? 1 : item.quantity);

            return (
              <tr key={item.id} className="border-t border-[color:var(--border)]">
                <td className="min-w-[180px] px-4 py-3 font-medium text-[color:var(--foreground)]">
                  <span className="flex items-center gap-2 break-words">
                    {weight !== null && (
                      <Scale className="h-3.5 w-3.5 flex-none text-[color:var(--muted-foreground-strong)]" aria-hidden="true" />
                    )}
                    {item.product.name}
                  </span>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-[color:var(--foreground)]">
                  {weight !== null ? `${weight.toFixed(3).replace(".", ",")} kg` : `${item.quantity} un`}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-[color:var(--muted-foreground-strong)]">
                  {weight !== null && item.product.pricePerKgCents
                    ? `${formatCurrency(item.product.pricePerKgCents)}/kg`
                    : formatCurrency(item.priceCents)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-bold tabular-nums text-[color:var(--foreground)]">
                  {formatCurrency(total)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="border-t border-[color:var(--border)] px-4 py-3">
        <Total label="Subtotal" value={formatCurrency(preOrder.subtotalCents)} />
        {preOrder.discountCents > 0 && (
          <Total label="Desconto" value={`-${formatCurrency(preOrder.discountCents)}`} />
        )}
        {preOrder.deliveryFeeCents > 0 && (
          <Total label="Taxa de entrega" value={formatCurrency(preOrder.deliveryFeeCents)} />
        )}
        <p className="mt-2 flex items-baseline justify-between border-t border-[color:var(--border)] pt-2.5 text-lg font-bold text-[color:var(--foreground)]">
          <span>Total</span>
          <span className="font-mono tabular-nums">{formatCurrency(preOrder.totalCents)}</span>
        </p>
      </div>
    </div>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex items-baseline justify-between py-0.5 text-[13px] text-[color:var(--muted-foreground-strong)]">
      <span>{label}</span>
      <span className="font-mono tabular-nums">{value}</span>
    </p>
  );
}

function DeliveryTab({
  preOrder,
  fulfillment,
  onTrack,
}: {
  preOrder: PreOrder;
  fulfillment: Fulfillment;
  onTrack: () => void;
}) {
  const address = preOrder.customer?.address;
  const addressLine =
    address && typeof address === "object"
      ? [address.street, address.number, address.neighborhood, address.city].filter(Boolean).join(", ")
      : null;

  if (fulfillment === "pickup") {
    return (
      <div className="flex max-w-md items-start gap-3 rounded-xl border border-[color:var(--border)] bg-[color:var(--card)] px-4 py-4">
        <Store className="mt-0.5 h-5 w-5 flex-none text-[color:var(--muted-foreground)]" />
        <div>
          <p className="text-sm font-semibold text-[color:var(--foreground)]">Retirada no balcão</p>
          <p className="mt-1 text-[13px] text-[color:var(--muted-foreground)]">O cliente retira no local.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex max-w-md flex-col gap-3">
      {fulfillment === "unknown" && (
        <p className="rounded-xl border border-dashed border-[color:var(--border-dark)] px-4 py-3 text-[13px] text-[color:var(--muted-foreground)]">
          Este pedido não registra se é entrega ou retirada — o cadastro ainda não guarda essa
          informação. Os dados abaixo vêm do cliente.
        </p>
      )}
      <dl className="overflow-hidden rounded-xl border border-[color:var(--border)] bg-[color:var(--card)] text-sm">
        <Field label="Endereço" value={addressLine ?? "Não cadastrado"} />
        <Field label="Entregador" value={preOrder.deliveryPerson?.name ?? "Não atribuído"} />
        <Field
          label="Previsão"
          value={preOrder.estimatedDeliveryTime ? formatDateTime(preOrder.estimatedDeliveryTime) : "Sem previsão"}
        />
        <Field label="Taxa" value={formatCurrency(preOrder.deliveryFeeCents)} />
      </dl>
      <Button variant="outline" onClick={onTrack} leftIcon={<MapPin className="h-4 w-4" />} className="self-start">
        Abrir rastreio
      </Button>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-[color:var(--border)] px-4 py-2.5 last:border-b-0">
      <dt className="text-[color:var(--muted-foreground)]">{label}</dt>
      <dd className="text-right font-medium text-[color:var(--foreground)]">{value}</dd>
    </div>
  );
}

function OverflowMenu({
  locked,
  onPrint,
  onTrack,
  onDelete,
}: {
  /** Pedido do cliente aguardando resposta: imprimir e apagar ficam desligados. */
  locked: boolean;
  onPrint: () => void;
  onTrack: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Esc fecha o menu mesmo com o foco fora dele (o clique no botão não move o foco para dentro).
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  return (
    <div className="relative">
      <Button
        ref={triggerRef}
        variant="outline"
        size="icon"
        aria-label="Mais ações"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <MoreVertical className="h-4 w-4" />
      </Button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" aria-hidden="true" onClick={() => setOpen(false)} />
          <div
            role="menu"
            className="absolute bottom-full right-0 z-50 mb-2 w-48 overflow-hidden rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] py-1 shadow-dropdown"
            onKeyDown={(event) => {
              if (event.key === "Escape") setOpen(false);
            }}
          >
            {locked && (
              <p className="px-3 pb-1.5 pt-1 text-[11.5px] font-semibold leading-snug" style={{ color: "var(--state-pronto-fg)" }}>
                {AWAITING_HINT}.
              </p>
            )}
            <MenuItem
              disabledHint={locked ? AWAITING_HINT : undefined}
              onClick={() => {
                setOpen(false);
                onPrint();
              }}
              icon={<Printer className="h-4 w-4" />}
            >
              Imprimir comanda
            </MenuItem>
            <MenuItem
              onClick={() => {
                setOpen(false);
                onTrack();
              }}
              icon={<MapPin className="h-4 w-4" />}
            >
              Rastrear entrega
            </MenuItem>
            <div className="my-1 border-t border-[color:var(--border)]" />
            <MenuItem
              destructive
              disabledHint={locked ? AWAITING_HINT : undefined}
              onClick={() => {
                setOpen(false);
                onDelete();
              }}
              icon={<Trash2 className="h-4 w-4" />}
            >
              Excluir pré-pedido
            </MenuItem>
          </div>
        </>
      )}
    </div>
  );
}

function MenuItem({
  children,
  icon,
  onClick,
  destructive,
  disabledHint,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
  onClick: () => void;
  destructive?: boolean;
  /** Quando existe, o item fica desligado e este texto explica por quê. */
  disabledHint?: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={Boolean(disabledHint)}
      title={disabledHint}
      className={cn(
        "flex min-h-[44px] w-full items-center gap-2.5 px-3 py-2.5 text-sm transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent",
        destructive
          ? "text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
          : "text-[color:var(--foreground)] hover:bg-[color:var(--muted)]",
      )}
    >
      <span className="text-[color:var(--muted-foreground)]">{icon}</span>
      {children}
    </button>
  );
}

/**
 * O cupom como terceira coluna: fica sempre visível ao lado do dossiê, sem
 * disputar espaço com o histórico nem exigir uma guia para aparecer.
 */
export function TicketColumn({
  preOrder,
  onPrint,
  className,
}: {
  preOrder: PreOrder | null;
  onPrint: () => void;
  className?: string;
}) {
  return (
    <aside
      aria-label="Comanda"
      className={cn(
        "scroll-slim flex min-h-0 min-w-0 flex-col overflow-y-auto border-l border-[color:var(--border)] bg-[color:var(--background)] px-3 py-4",
        className,
      )}
    >
      {/* Sem pedido escolhido o próprio estado vazio já nomeia a coluna, e sem o
          título os três estados vazios alinham pelo mesmo topo. */}
      {preOrder && (
        <div className="mb-4 flex items-center gap-2 pl-2">
          <h3 className="flex-1 text-center text-[11px] font-bold uppercase tracking-[0.11em] text-[color:var(--muted-foreground-strong)]">
            Comanda
          </h3>
          <span title={isAwaiting(preOrder) ? AWAITING_HINT : "Imprimir comanda"} className="inline-flex">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={onPrint}
              disabled={isAwaiting(preOrder)}
              aria-label={isAwaiting(preOrder) ? `Imprimir comanda. ${AWAITING_HINT}` : "Imprimir comanda"}
              className="h-8 w-8 shrink-0"
            >
              <Printer className="h-4 w-4" />
            </Button>
          </span>
        </div>
      )}
      {preOrder ? (
        <div className="flex justify-center px-1 py-2">
          <ThermalTicket preOrder={preOrder} />
        </div>
      ) : (
        <div className="flex flex-1 items-start justify-center pt-11">
          <EmptyState
            size="sm"
            variant="default"
            icon={Receipt}
            title="Sem comanda"
            description="A comanda do pedido escolhido aparece aqui, como sai na impressora."
          />
        </div>
      )}
    </aside>
  );
}
