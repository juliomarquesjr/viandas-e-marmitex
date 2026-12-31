"use client";

import type { PreOrdersView } from "@/lib/profile/rules";
import { cn } from "@/lib/utils";
import { Columns3, Rows3 } from "lucide-react";

const VIEWS = [
  { id: "table", label: "Tabela", icon: Rows3 },
  { id: "board", label: "Quadro", icon: Columns3 },
] as const;

/** Só a visualização ligada mostra o nome: a barra precisa caber em monitor pequeno. */
export function ViewSwitch({ view, onChange }: { view: PreOrdersView; onChange: (view: PreOrdersView) => void }) {
  return (
    <div
      role="group"
      aria-label="Visualização"
      className="flex shrink-0 rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-0.5"
    >
      {VIEWS.map(({ id, label, icon: Icon }) => {
        const active = view === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => !active && onChange(id)}
            aria-pressed={active}
            aria-label={`Ver em ${label.toLowerCase()}`}
            title={`Ver em ${label.toLowerCase()}`}
            className={cn(
              "flex h-[34px] min-w-[34px] items-center justify-center gap-1.5 rounded-md px-2 text-xs font-semibold transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]",
              active
                ? "bg-primary/10 text-[color:var(--accent-foreground)]"
                : "text-[color:var(--muted-foreground-strong)] hover:text-[color:var(--foreground)]",
            )}
          >
            <Icon className="h-[17px] w-[17px]" aria-hidden="true" />
            {active && label}
          </button>
        );
      })}
    </div>
  );
}
