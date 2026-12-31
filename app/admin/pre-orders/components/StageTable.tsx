"use client";

import { cn } from "@/lib/utils";
import { ChevronDown, Scale } from "lucide-react";
import { useState } from "react";
import {
  STAGE_META,
  describeItems,
  formatAge,
  formatCurrency,
  isExpiredAwaiting,
  isOnline,
  stageVars,
  timeNoteOf,
  weightOf,
  type PreOrder,
  type PreOrderStage,
} from "../lib/preOrderView";
import { ExpiredBadge, OnlineBadge } from "./OnlineBadge";
import { OrderActions, type OrderHandlers } from "./OrderActions";

export type StageGroup = { stage: PreOrderStage; items: PreOrder[]; count: number; totalCents: number };

/**
 * A tabela separada por etapa. Cada faixa resume a etapa e fica presa no topo enquanto os pedidos dela rolam;
 * etapa vazia não ocupa espaço. As colunas seguem a largura da área, não a da janela: com o menu lateral
 * aberto, um monitor de 1024 px deixa só uns 740 px para a tabela.
 */
export function StageTable({ groups, handlers }: { groups: StageGroup[]; handlers: OrderHandlers }) {
  const [closed, setClosed] = useState<ReadonlySet<PreOrderStage>>(new Set());

  const toggle = (stage: PreOrderStage) =>
    setClosed((current) => {
      const next = new Set(current);
      if (!next.delete(stage)) next.add(stage);
      return next;
    });

  return (
    <>
      {groups.map(({ stage, items, count, totalCents }) => {
        const open = !closed.has(stage);
        const oldest = Math.min(...items.map((item) => new Date(item.createdAt).getTime()));
        // Com páginas por carregar, o mais antigo da tela pode não ser o mais antigo da etapa.
        const age = items.length === count ? formatAge(new Date(oldest), handlers.now) : null;

        return (
          <section key={stage} style={stageVars(stage)} aria-label={STAGE_META[stage].label}>
            <h2 className="sticky top-0 z-10">
              <button
                type="button"
                onClick={() => toggle(stage)}
                aria-expanded={open}
                title={open ? "Recolher a etapa" : "Abrir a etapa"}
                className="flex h-8 w-full items-center gap-2 border-b border-[color:var(--border)] px-3 text-left text-[13px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--ring)]"
                style={{ background: "var(--st-bg)", color: "var(--st-fg)" }}
              >
                <ChevronDown className={cn("h-4 w-4 flex-none transition-transform", !open && "-rotate-90")} aria-hidden="true" />
                <span className="truncate">{STAGE_META[stage].label}</span>
                <span className="tabular-nums">{count}</span>
                {age && <span className="truncate text-[12.5px] font-medium max-sm:hidden">mais antigo {age}</span>}
                <span className="ml-auto flex-none tabular-nums">{formatCurrency(totalCents)}</span>
              </button>
            </h2>
            {open && (
              <ul>
                {items.map((preOrder) => (
                  <TableRow key={preOrder.id} preOrder={preOrder} handlers={handlers} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}

function TableRow({ preOrder, handlers }: { preOrder: PreOrder; handlers: OrderHandlers }) {
  const { now } = handlers;
  const name = preOrder.customer?.name ?? "Venda avulsa";
  const notes = preOrder.notes?.trim();
  const note = timeNoteOf(preOrder, now);
  const selected = handlers.selectedId === preOrder.id;

  return (
    <li
      data-order={preOrder.id}
      onClick={() => handlers.onOpen(preOrder)}
      className={cn(
        "grid cursor-pointer items-center gap-x-3 gap-y-1 border-b border-[color:var(--border)] px-3 py-1 max-[640px]:py-2.5",
        "grid-cols-[minmax(0,1fr)_auto]",
        "@[620px]:min-h-[46px] @[620px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_184px]",
        "@[900px]:grid-cols-[minmax(0,24fr)_minmax(0,30fr)_minmax(0,14fr)_92px_184px]",
        selected ? "bg-[color:var(--primary-lighter)]" : "hover:bg-[color:var(--muted)]",
      )}
    >
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            aria-current={selected ? "true" : undefined}
            title="Ver detalhes"
            className={cn(
              "min-w-0 truncate rounded text-left text-sm font-semibold hover:underline",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]",
              preOrder.customer ? "text-[color:var(--foreground)]" : "text-[color:var(--muted-foreground-strong)]",
            )}
          >
            {name}
          </button>
          {isOnline(preOrder) && <OnlineBadge />}
          {isExpiredAwaiting(preOrder, now) && <ExpiredBadge />}
        </div>
        <p className="truncate text-xs tabular-nums text-[color:var(--muted-foreground-strong)] @[900px]:hidden">{note}</p>
      </div>

      <div className="min-w-0 max-[640px]:order-3 max-[640px]:col-span-2">
        <p className="flex min-w-0 items-center gap-1 text-[13px] leading-[17px] text-[color:var(--foreground)]" title={describeItems(preOrder.items, 99)}>
          {preOrder.items.some((item) => weightOf(item) !== null) && <Scale className="h-3 w-3 flex-none" aria-hidden="true" />}
          <span className="truncate">{describeItems(preOrder.items, 3)}</span>
        </p>
        {notes && (
          <p title={notes} className="truncate text-[12.5px] font-medium leading-[17px]" style={{ color: "var(--state-pronto-fg)" }}>
            {notes}
          </p>
        )}
      </div>

      <p className="hidden truncate text-[13px] tabular-nums text-[color:var(--muted-foreground-strong)] @[900px]:block">{note}</p>
      <p className="whitespace-nowrap text-right text-sm font-bold tabular-nums text-[color:var(--foreground)]">
        {formatCurrency(preOrder.totalCents)}
      </p>
      {/* O botão age no pedido; só o resto da linha abre os detalhes. */}
      <div className="flex justify-end max-[640px]:order-4 max-[640px]:col-span-2" onClick={(event) => event.stopPropagation()}>
        <OrderActions preOrder={preOrder} handlers={handlers} />
      </div>
    </li>
  );
}
