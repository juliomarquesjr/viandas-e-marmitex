"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react"
import { DayPicker, type Matcher } from "react-day-picker"
import { ptBR } from "react-day-picker/locale"

import { fromKey, toKey } from "@/lib/date-field"
import { todaySP } from "@/lib/date-range"

interface CalendarProps {
    /** Dia escolhido, "AAAA-MM-DD" ou "" */
    value: string
    onSelect: (day: string) => void
    min?: string
    max?: string
    /** Leva o foco ao dia escolhido ao abrir (quem usa o teclado navega pelas setas) */
    autoFocus?: boolean
}

const NAV = "inline-flex h-9 w-9 items-center justify-center rounded-md text-[color:var(--muted-foreground)] outline-none hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)] focus-visible:ring-2 focus-visible:ring-primary/40"

/** Calendário de um dia, no visual do tema. */
export function Calendar({ value, onSelect, min, max, autoFocus }: CalendarProps) {
    const today = fromKey(todaySP()) ?? new Date()
    const selected = fromKey(value) ?? undefined
    const minDate = min ? fromKey(min) : null
    const maxDate = max ? fromKey(max) : null
    const [month, setMonth] = React.useState(selected ?? (maxDate && maxDate < today ? maxDate : today))
    const move = (months: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + months, 1, 12))

    const disabled: Matcher[] = []
    if (minDate) disabled.push({ before: minDate })
    if (maxDate) disabled.push({ after: maxDate })

    return (
        <div>
            <div className="mb-2 flex items-center">
                <button type="button" className={NAV} onClick={() => move(-12)} aria-label="Ano anterior"><ChevronsLeft className="h-4 w-4" /></button>
                <button type="button" className={NAV} onClick={() => move(-1)} aria-label="Mês anterior"><ChevronLeft className="h-4 w-4" /></button>
                <span className="flex-1 text-center text-sm font-semibold first-letter:uppercase" aria-live="polite">
                    {month.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
                </span>
                <button type="button" className={NAV} onClick={() => move(1)} aria-label="Próximo mês"><ChevronRight className="h-4 w-4" /></button>
                <button type="button" className={NAV} onClick={() => move(12)} aria-label="Próximo ano"><ChevronsRight className="h-4 w-4" /></button>
            </div>
            <DayPicker
                mode="single"
                required
                locale={ptBR}
                today={today}
                month={month}
                onMonthChange={setMonth}
                selected={selected}
                onSelect={(d) => onSelect(toKey(d))}
                disabled={disabled}
                autoFocus={autoFocus}
                hideNavigation
                showOutsideDays
                classNames={{
                    month_caption: "sr-only",
                    month_grid: "w-full border-collapse",
                    weekday: "h-8 w-9 p-0 text-center text-xs font-medium text-[color:var(--muted-foreground)]",
                    day: "group p-0 text-center",
                    day_button: "inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-sm text-[color:var(--foreground)] outline-none hover:bg-[color:var(--muted)] focus-visible:ring-2 focus-visible:ring-primary/40 disabled:pointer-events-none disabled:opacity-35 pointer-coarse:h-10 pointer-coarse:w-10 group-data-[outside=true]:text-[color:var(--muted-foreground)] group-data-[today=true]:font-bold group-data-[today=true]:text-[color:var(--accent-foreground)] group-data-[today=true]:ring-1 group-data-[today=true]:ring-inset group-data-[today=true]:ring-primary/50 group-data-[selected=true]:bg-primary group-data-[selected=true]:font-semibold group-data-[selected=true]:text-white!",
                }}
            />
        </div>
    )
}
