"use client";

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
  RotateCcw,
  Scale,
  StickyNote,
  Store,
  Trash2,
  Truck,
  X,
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
import { actionsFor } from "../lib/stageActions";
import { CustomerNoticeSwitch } from "./CustomerNoticeSwitch";
import { AwaitingWait, OnlineBadge } from "./OnlineBadge";
import { StageActionButton } from "./OrderActions";
import { PreOrderTimeline } from "./PreOrderTimeline";
import { StagePicker } from "./StagePicker";
import { ThermalTicket } from "./ThermalTicket";

const CLOSED_HINT = "Pedido encerrado";

interface PreOrderDossierProps {
  preOrder: PreOrder;
  now: Date;
  advancing: boolean;
  onClose: () => void;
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

type Tab = "itens" | "comanda" | "historico" | "entrega";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "itens", label: "Itens" },
  { id: "comanda", label: "Comanda" },
  { id: "historico", label: "Histórico" },
  { id: "entrega", label: "Entrega" },
];

/** O pedido aberto: painel estreito sobre a tabela ou o quadro. */

export function PreOrderDossier({
  preOrder,
  now,
  advancing,
  onClose,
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
  const actions = actionsFor(preOrder);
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
      <header className="flex-none bg-[color:var(--card)] pb-2.5 pl-4 pr-2 pt-2">
        <div className="flex items-center gap-2">
          <h2 className="min-w-0 truncate text-[17px] font-bold tracking-tight text-[color:var(--foreground)]">
            {preOrder.customer?.name ?? "Venda avulsa"}
          </h2>
          {isOnline(preOrder) && <OnlineBadge />}
          <p
            className="ml-auto flex-none whitespace-nowrap pl-2 text-[19px] font-bold tabular-nums tracking-tight"
            style={{ color: due ? "var(--state-cobrar-fg)" : "var(--foreground)" }}
          >
            {formatCurrency(preOrder.totalCents)}
          </p>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar o pedido" title="Fechar (Esc)" className="flex-none">
            <X className="h-[18px] w-[18px]" />
          </Button>
        </div>
        <p className="truncate pr-2 text-xs tabular-nums text-[color:var(--muted-foreground-strong)]">
          {[
            preOrder.customer?.phone,
            `#${preOrder.id.slice(-4).toUpperCase()}`,
            `anotado ${formatWhen(preOrder.createdAt, now)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2 empty:hidden">
          {/* Aguardando aprovação, a faixa logo abaixo já conta a etapa e ela não se escolhe à mão. */}
          {!awaiting && <StagePicker stage={stage} disabled={advancing} locked={closedOnline} onChange={onAdvance} />}
          {fulfillment !== "unknown" && (
            <span className="inline-flex h-9 items-center gap-2 rounded-full border border-[color:var(--border)] px-3.5 text-[13px] font-semibold text-[color:var(--muted-foreground-strong)]">
              {fulfillment === "pickup" ? <Store className="h-4 w-4" /> : <Truck className="h-4 w-4" />}
              {fulfillment === "pickup" ? "Balcão" : "Entrega"}
            </span>
          )}
        </div>
      </header>

      <OnlineStatusBanner preOrder={preOrder} now={now} awaiting={awaiting} expired={expired} />

      {/* Só enquanto o pedido ainda anda (da aprovação até a rota) e o cliente tem WhatsApp */}
      {preOrder.customer?.phoneIsWhatsapp && preOrder.customer.phone && ["aprovacao", "fila", "producao", "pronto", "rota"].includes(stage) && (
        <div className="border-b border-[color:var(--border)] bg-[color:var(--card)] px-4 py-2">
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
        className="flex flex-none border-b border-[color:var(--border)] bg-[color:var(--card)] px-2"
      >
        {TABS.map(({ id, label }) => (
          <TabButton key={id} active={tab === id} onClick={() => setTab(id)}>
            {label}
          </TabButton>
        ))}
      </div>

      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {preOrder.notes?.trim() && tab !== "comanda" && (
          <p
            className={cn(
              "mb-3 flex items-start gap-2 rounded-lg border border-l-[3px] border-[color:var(--border)] bg-[color:var(--card)] px-3 py-2 leading-snug text-[color:var(--foreground)]",
              awaiting ? "text-sm font-medium" : "text-[13px]",
            )}
            style={{ borderLeftColor: "var(--state-pronto)" }}
          >
            <StickyNote className="mt-0.5 h-3.5 w-3.5 flex-none text-[color:var(--muted-foreground-strong)]" aria-hidden="true" />
            <span className="min-w-0 break-words">
              {isOnline(preOrder) && (
                <span className="mb-0.5 block text-xs font-semibold text-[color:var(--muted-foreground-strong)]">O cliente escreveu</span>
              )}
              {preOrder.notes}
            </span>
          </p>
        )}
        {tab === "itens" && <ItemsTab preOrder={preOrder} />}
        {tab === "comanda" && (
          <div className="flex flex-col items-center gap-5 pb-3">
            <Gate hint={awaiting ? AWAITING_HINT : null}>
              <Button variant="outline" disabled={awaiting} onClick={onPrint} leftIcon={<Printer className="h-4 w-4" />}>
                Imprimir comanda
              </Button>
            </Gate>
            <ThermalTicket preOrder={preOrder} />
          </div>
        )}
        {tab === "historico" && <PreOrderTimeline preOrder={preOrder} now={now} />}
        {tab === "entrega" && (
          <DeliveryTab preOrder={preOrder} fulfillment={fulfillment} onTrack={onTrack} />
        )}
      </div>

      <footer className="flex-none border-t border-[color:var(--border)] bg-[color:var(--card)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {awaiting && (
            <OrderResponseButtons
              orderId={preOrder.id}
              customerName={preOrder.customer?.name}
              summary={describeItems(preOrder.items, 6)}
              totalCents={preOrder.totalCents}
              expired={expired}
              size="default"
              className="flex-1 [&>button]:flex-1"
              onResponded={onResponded}
            />
          )}
          {actions.map((action) => (
            <StageActionButton
              key={action.label}
              action={action}
              disabled={advancing}
              onClick={() => (action.kind === "receive" ? onStartReceive() : onAdvance(action.next!))}
              className="h-10 flex-1 px-3 text-[13.5px]"
            >
              <action.icon className="h-4 w-4 flex-none" aria-hidden="true" />
              {actions.length > 1 ? action.short : action.label}
              {action.kind === "receive" && <span className="tabular-nums">{formatCurrency(preOrder.totalCents)}</span>}
            </StageActionButton>
          ))}
          <Gate hint={editHint}>
            <Button
              variant="outline"
              disabled={Boolean(editHint)}
              title={editHint ?? undefined}
              aria-describedby={editHint ? lockHintId : undefined}
              onClick={onEdit}
              leftIcon={<Pencil className="h-4 w-4" />}
            >
              Editar
            </Button>
          </Gate>
          <OverflowMenu
            locked={awaiting}
            cancelled={cancelled}
            onCancel={closedOnline ? null : onCancel}
            onPrint={onPrint}
            onTrack={onTrack}
            onDelete={onDelete}
          />
        </div>
        {editHint && (
          <span id={lockHintId} className="sr-only">
            {editHint}
          </span>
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
        className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[color:var(--border)] px-4 py-2 text-[13px]"
        style={{ background: "var(--state-aprovacao-bg)", color: "var(--state-aprovacao-fg)" }}
      >
        <Hourglass className="h-4 w-4 flex-none" aria-hidden="true" />
        <span className="font-bold">Aguardando a sua resposta</span>
        <AwaitingWait preOrder={preOrder} now={now} />
        <span className="font-medium">
          {expired
            ? "Passou do prazo: só dá para recusar, e o cliente é avisado."
            : "Aceite ou recuse para liberar as outras ações."}
        </span>
      </div>
    );
  }

  if (preOrder.approval === "rejected") {
    return (
      <div
        role="status"
        className="flex items-start gap-2 border-b border-[color:var(--border)] px-4 py-2 text-[13px]"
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
        className="flex items-center gap-2 border-b border-[color:var(--border)] px-4 py-2 text-[13px]"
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
        className="flex items-center gap-2 border-b border-[color:var(--border)] px-4 py-2 text-[13px]"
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
        "border-b-2 px-3 py-2 text-[13px] font-semibold transition-colors",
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

/** A leitura de conferência: quantidade, unitário e total de cada item antes de fechar. */
function ItemsTab({ preOrder }: { preOrder: PreOrder }) {
  return (
    <div className="rounded-xl border border-[color:var(--border)] bg-[color:var(--card)]">
      <ul>
        {preOrder.items.map((item) => {
          const weight = weightOf(item);
          const unit =
            weight !== null && item.product.pricePerKgCents
              ? `${formatCurrency(item.product.pricePerKgCents)}/kg`
              : `${formatCurrency(item.priceCents)}${weight === null ? " cada" : ""}`;

          return (
            <li key={item.id} className="flex items-start gap-3 border-b border-[color:var(--border)] px-3.5 py-2 text-sm last:border-b-0">
              <span className="w-16 flex-none font-semibold tabular-nums text-[color:var(--foreground)]">
                {weight !== null ? `${weight.toFixed(3).replace(".", ",")} kg` : `${item.quantity} un`}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium text-[color:var(--foreground)]">
                  {weight !== null && <Scale className="mr-1.5 inline h-3.5 w-3.5 text-[color:var(--muted-foreground-strong)]" aria-hidden="true" />}
                  {item.product.name}
                </span>
                <span className="block text-xs tabular-nums text-[color:var(--muted-foreground-strong)]">{unit}</span>
              </span>
              <span className="flex-none font-semibold tabular-nums text-[color:var(--foreground)]">
                {formatCurrency(item.priceCents * (weight !== null ? 1 : item.quantity))}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="border-t border-[color:var(--border)] px-3.5 py-2.5">
        <Total label="Subtotal" value={formatCurrency(preOrder.subtotalCents)} />
        {preOrder.discountCents > 0 && (
          <Total label="Desconto" value={`-${formatCurrency(preOrder.discountCents)}`} />
        )}
        {preOrder.deliveryFeeCents > 0 && (
          <Total label="Taxa de entrega" value={formatCurrency(preOrder.deliveryFeeCents)} />
        )}
        <p className="mt-2 flex items-baseline justify-between border-t border-[color:var(--border)] pt-2 text-base font-bold text-[color:var(--foreground)]">
          <span>Total</span>
          <span className="tabular-nums">{formatCurrency(preOrder.totalCents)}</span>
        </p>
      </div>
    </div>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex items-baseline justify-between py-0.5 text-[13px] text-[color:var(--muted-foreground-strong)]">
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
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
  cancelled,
  onCancel,
  onPrint,
  onTrack,
  onDelete,
}: {
  /** Pedido do cliente aguardando resposta: imprimir, cancelar e apagar ficam desligados. */
  locked: boolean;
  cancelled: boolean;
  /** null: recusado ou cancelado pelo cliente, que já foi avisado do desfecho e não reabre. */
  onCancel: (() => void) | null;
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
            className="absolute bottom-full right-0 z-50 mb-2 w-56 overflow-hidden rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] py-1 shadow-dropdown"
            onKeyDown={(event) => {
              if (event.key === "Escape") setOpen(false);
            }}
          >
            {locked && (
              <p className="px-3 pb-1.5 pt-1 text-[11.5px] font-semibold leading-snug" style={{ color: "var(--state-aprovacao-fg)" }}>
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
            {/* Cancelar é estado, não exclusão: o pedido fica no banco e dá para reabrir. */}
            {onCancel && (
              <MenuItem
                disabledHint={locked ? AWAITING_HINT : undefined}
                onClick={() => {
                  setOpen(false);
                  onCancel();
                }}
                icon={cancelled ? <RotateCcw className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
              >
                {cancelled ? "Reabrir pedido" : "Cancelar pedido"}
              </MenuItem>
            )}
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
