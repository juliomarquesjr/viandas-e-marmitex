"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@/app/components/ui/popover";
import { Button } from "@/app/components/ui/button";
import { Package } from "lucide-react";
import { formatTallyAmount, type ItemTally } from "../lib/preOrderView";

/** O que ainda vai para a panela: a soma dos produtos dos pedidos na fila e em produção. */
export function ProductionPopover({ items, orderCount }: { items: ItemTally[]; orderCount: number }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          title="O que produzir"
          aria-label="O que produzir"
          className="h-10 shrink-0 px-3"
          leftIcon={<Package className="h-4 w-4" />}
        >
          <span className="hidden @[960px]:inline">Produzir</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[320px] p-0">
        <div className="px-4 pb-2.5 pt-3.5">
          <h2 className="text-sm font-bold">O que produzir</h2>
          <p className="mt-0.5 text-xs text-[color:var(--muted-foreground-strong)]">
            {items.length === 0
              ? "Nenhum pedido na fila nem em produção."
              : `${orderCount} pedido${orderCount !== 1 ? "s" : ""} na fila e em produção`}
          </p>
        </div>
        {items.length > 0 && (
          <ul className="scroll-slim max-h-[50vh] overflow-y-auto pb-1.5">
            {items.map((item) => (
              <li key={item.productId} className="flex gap-3 border-t border-[color:var(--border)] px-4 py-2 text-sm">
                <strong className="w-20 flex-none text-right tabular-nums">{formatTallyAmount(item)}</strong>
                <span className="min-w-0 break-words">{item.name}</span>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
