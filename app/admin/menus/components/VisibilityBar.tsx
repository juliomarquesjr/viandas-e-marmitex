"use client";

import { MENU_DAYS_AHEAD } from "@/lib/daily-menu";
import { Eye } from "lucide-react";
import { addDays, longDay } from "../lib";

interface Props {
  today: string;
  daysAhead: number;
  saving: boolean;
  onChange: (days: number) => void;
}

/** Quanto o cliente enxerga: os cardápios publicados até N dias à frente. Rascunho ele nunca vê. */
export function VisibilityBar({ today, daysAhead, saving, onChange }: Props) {
  const options = MENU_DAYS_AHEAD.OPTIONS.includes(daysAhead as never) ? [...MENU_DAYS_AHEAD.OPTIONS] : [...MENU_DAYS_AHEAD.OPTIONS, daysAhead].sort((a, b) => a - b);
  return (
    <section
      aria-label="Quanto o cliente enxerga"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-[color:var(--border-dark)] bg-[color:var(--card)] px-4 py-3.5 text-[color:var(--foreground)]"
    >
      <span className="hidden h-10 w-10 flex-none items-center justify-center rounded-lg bg-[color:var(--accent)] text-[color:var(--accent-foreground)] sm:flex">
        <Eye className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-base font-bold leading-snug">O cliente vê os publicados até {longDay(addDays(today, daysAhead)).toLowerCase()}</p>
        <p className="mt-0.5 text-sm text-[color:var(--muted-foreground-strong)]">Depois disso, cada dia aparece sozinho quando chegar perto. Rascunho ele nunca vê.</p>
      </div>
      <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
        <span className="text-sm font-bold">Mostrar até</span>
        <div role="group" aria-label="Dias à frente que o cliente vê" className="flex gap-0.5 rounded-xl bg-[color:var(--muted)] p-[3px]">
          {options.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={n === daysAhead}
              disabled={saving}
              onClick={() => n !== daysAhead && onChange(n)}
              className={`min-h-[44px] whitespace-nowrap rounded-lg px-3 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60 ${
                n === daysAhead ? "bg-primary text-primary-foreground" : "hover:bg-[color:var(--card)]"
              }`}
            >
              {n === 1 ? "Amanhã" : `${n} dias`}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
