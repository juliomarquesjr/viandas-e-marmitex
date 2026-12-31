"use client";

import { cn } from "@/lib/utils";
import { formatCurrency, describeItems, isExpiredAwaiting, isOnline, stageVars, STAGE_META, timeNoteOf, type PreOrder } from "../lib/preOrderView";
import { ExpiredBadge, OnlineBadge } from "./OnlineBadge";
import { OrderActions, type OrderHandlers } from "./OrderActions";
import type { StageGroup } from "./StageTable";

/** O dia em colunas, uma por etapa e na ordem do fluxo. Cada coluna rola sozinha; sem largura para todas, o quadro rola para o lado. */
export function StageBoard({ groups, handlers }: { groups: StageGroup[]; handlers: OrderHandlers }) {
  return (
    <div className="scroll-slim grid h-full auto-cols-[minmax(159px,1fr)] grid-flow-col gap-2 overflow-x-auto max-sm:auto-cols-[80%]">
      {groups.map(({ stage, items, count, totalCents }) => (
        <section
          key={stage}
          style={stageVars(stage)}
          aria-label={STAGE_META[stage].label}
          className="@container flex min-h-0 flex-col overflow-hidden rounded-xl border border-[color:var(--border)] bg-[color:var(--muted)]"
        >
          <h2
            title={`${STAGE_META[stage].label}: ${formatCurrency(totalCents)}`}
            className="flex h-[34px] flex-none items-center gap-1.5 border-b border-[color:var(--border)] px-2.5 text-[13px] font-bold"
            style={{ background: "var(--st-bg)", color: "var(--st-fg)" }}
          >
            <span className="truncate @[180px]:hidden">{STAGE_META[stage].railLabel}</span>
            <span className="hidden truncate @[180px]:inline">{STAGE_META[stage].label}</span>
            <span className="ml-auto tabular-nums">{count}</span>
          </h2>
          <div className="scroll-slim flex min-h-0 flex-1 flex-col gap-[7px] overflow-y-auto p-[7px]">
            {items.length === 0 ? (
              <p className="py-5 text-center text-[13px] text-[color:var(--muted-foreground-strong)]">
                {count > 0 ? "Use “Carregar mais”" : "Nada aqui agora"}
              </p>
            ) : (
              items.map((preOrder) => <BoardCard key={preOrder.id} preOrder={preOrder} handlers={handlers} />)
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

function BoardCard({ preOrder, handlers }: { preOrder: PreOrder; handlers: OrderHandlers }) {
  const notes = preOrder.notes?.trim();
  const selected = handlers.selectedId === preOrder.id;
  const expired = isExpiredAwaiting(preOrder, handlers.now);

  return (
    <article
      data-order={preOrder.id}
      className={cn(
        "flex-none rounded-[10px] border bg-[color:var(--card)] px-[9px] pb-[9px] pt-2",
        selected ? "border-primary ring-1 ring-primary" : "border-[color:var(--border)]",
      )}
    >
      <button
        type="button"
        onClick={() => handlers.onOpen(preOrder)}
        aria-current={selected ? "true" : undefined}
        title="Ver detalhes"
        className="block w-full rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]"
      >
        <span className="flex items-center gap-1.5">
          <span className="min-w-0 truncate text-sm font-semibold text-[color:var(--foreground)]">
            {preOrder.customer?.name ?? "Venda avulsa"}
          </span>
          {isOnline(preOrder) && <OnlineBadge compact />}
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-2 text-[12px] text-[color:var(--muted-foreground-strong)]">
          <span className="flex-none text-[13.5px] font-bold tabular-nums text-[color:var(--foreground)]">{formatCurrency(preOrder.totalCents)}</span>
          {expired ? <ExpiredBadge /> : <span title={timeNoteOf(preOrder, handlers.now)} className="truncate tabular-nums">{timeNoteOf(preOrder, handlers.now, true)}</span>}
        </span>
        <span title={describeItems(preOrder.items, 99)} className="mb-1.5 mt-0.5 block truncate text-[12.5px] text-[color:var(--muted-foreground-strong)]">
          {describeItems(preOrder.items, 3)}
        </span>
        {notes && (
          <span
            title={notes}
            className="mb-[7px] block truncate rounded-md px-[7px] py-0.5 text-[12.5px] font-medium"
            style={{ background: "var(--state-pronto-bg)", color: "var(--state-pronto-fg)" }}
          >
            {notes}
          </span>
        )}
      </button>
      <OrderActions preOrder={preOrder} handlers={handlers} fill />
    </article>
  );
}
