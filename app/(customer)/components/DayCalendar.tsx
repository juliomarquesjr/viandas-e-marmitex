"use client";

import { fromKey, toKey } from "@/lib/date-field";
import { ChevronLeft, ChevronRight } from "lucide-react";
import * as React from "react";
import { formatMonthLabel } from "../lib/format";
import "./ficha/calendar.css";

const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];

/** Calendário de um dia, com o visual do calendário de período da Ficha. */
export function DayCalendar({ value, today, max, onSelect }: { value: string; today: string; max: string; onSelect: (day: string) => void }) {
  const [first, setFirst] = React.useState(() => {
    const d = fromKey(value) ?? new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1, 12);
  });
  const showMonth = (offset: number) => setFirst(new Date(first.getFullYear(), first.getMonth() + offset, 1, 12));
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const month = formatMonthLabel(first);

  return (
    <div className="c-cal">
      <div className="c-cal-nav">
        <button type="button" className="c-x" onClick={() => showMonth(-1)} aria-label="Mês anterior">
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <strong aria-live="polite">{month}</strong>
        <button type="button" className="c-x" onClick={() => showMonth(1)} aria-label="Próximo mês" disabled={toKey(first).slice(0, 7) >= max.slice(0, 7)}>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="c-cal-grid" role="group" aria-label={`Dias de ${month}`}>
        {WEEKDAYS.map((w, i) => (
          <span key={i} className="c-cal-wd" aria-hidden="true">
            {w}
          </span>
        ))}
        {Array.from({ length: first.getDay() }, (_, i) => (
          <span key={`b${i}`} className="c-cal-blank" aria-hidden="true" />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const date = new Date(first.getFullYear(), first.getMonth(), i + 1, 12);
          const key = toKey(date);
          return (
            <button
              key={key}
              type="button"
              className="c-cal-day"
              data-edge={key === value ? "single" : undefined}
              data-today={key === today ? "true" : undefined}
              aria-pressed={key === value}
              aria-label={date.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })}
              disabled={key > max}
              onClick={() => onSelect(key)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
