"use client"

import * as PopoverPrimitive from "@radix-ui/react-popover"
import { Calendar as CalendarIcon } from "lucide-react"
import * as React from "react"

import { Calendar } from "@/app/components/ui/calendar"
import { Input } from "@/app/components/ui/input"
import { PopoverContent } from "@/app/components/ui/popover"
import { keyToText, maskText, textToKey } from "@/lib/date-field"
import { todaySP } from "@/lib/date-range"
import { cn } from "@/lib/utils"

interface DateFieldProps {
    /** "AAAA-MM-DD" ou "", igual ao <input type="date"> */
    value: string
    /** Só recebe um dia completo e dentro de min/max, ou "" quando o campo é limpo */
    onValueChange: (value: string) => void
    min?: string
    max?: string
    id?: string
    /** Tamanho e cor do campo (vai no input) */
    className?: string
    /** Largura e posição (vai na caixa em volta) */
    wrapperClassName?: string
    disabled?: boolean
    required?: boolean
    onBlur?: () => void
    "aria-label"?: string
}

/**
 * Campo de data no lugar do <input type="date">, cujo calendário é desenhado pelo navegador e não
 * segue o tema. Dá para digitar (dd/mm/aaaa) ou escolher no calendário.
 */
export function DateField({ value, onValueChange, min, max, id, className, wrapperClassName, disabled, required, onBlur, "aria-label": ariaLabel }: DateFieldProps) {
    const [open, setOpen] = React.useState(false)
    // o que está sendo digitado; null = mostra o valor
    const [draft, setDraft] = React.useState<string | null>(null)
    const [focusCalendar, setFocusCalendar] = React.useState(false)
    const [touch, setTouch] = React.useState(false)
    const wrapper = React.useRef<HTMLDivElement>(null)
    const input = React.useRef<HTMLInputElement>(null)
    React.useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), [])

    const inRange = (day: string) => (!min || day >= min) && (!max || day <= max)
    const text = draft ?? keyToText(value)
    const typedDay = draft ? textToKey(draft) : null
    const invalid = draft !== null && draft.length >= 10 && (!typedDay || !inRange(typedDay))

    const type = (field: HTMLInputElement) => {
        const raw = field.value
        const typingAtEnd = raw.length > text.length && field.selectionStart === raw.length
        const day = textToKey(raw)
        const next = day ? keyToText(day) : typingAtEnd ? maskText(raw) : raw.replace(/[^\d/]/g, "").slice(0, 10)
        setDraft(next)
        if (next === "") onValueChange("")
        const complete = textToKey(next)
        if (complete && complete !== value && inRange(complete)) onValueChange(complete)
    }
    const pick = (day: string) => {
        setDraft(null)
        setOpen(false)
        input.current?.focus()
        if (day !== value) onValueChange(day)
    }
    const openWith = (calendarFocus: boolean) => {
        setFocusCalendar(calendarFocus)
        setOpen(true)
    }
    const today = todaySP()

    return (
        <PopoverPrimitive.Root open={open && !disabled} onOpenChange={setOpen}>
            <PopoverPrimitive.Anchor asChild>
                <div ref={wrapper} className={cn("relative w-full", wrapperClassName)}>
                    <Input
                        ref={input}
                        id={id}
                        type="text"
                        inputMode={touch ? "none" : "numeric"}
                        autoComplete="off"
                        placeholder="dd/mm/aaaa"
                        value={text}
                        disabled={disabled}
                        required={required}
                        aria-label={ariaLabel}
                        aria-invalid={invalid || undefined}
                        onChange={(e) => type(e.target)}
                        onClick={() => openWith(false)}
                        onKeyDown={(e) => {
                            if (e.key === "ArrowDown") {
                                e.preventDefault()
                                openWith(true)
                            } else if (e.key === "Tab" || e.key === "Enter") setOpen(false)
                        }}
                        onBlur={() => {
                            setDraft(null)
                            onBlur?.()
                        }}
                        className={cn("pl-9 tabular-nums", className, invalid && "border-red-400 focus:border-red-400 focus:ring-red-400/20")}
                    />
                    <button
                        type="button"
                        disabled={disabled}
                        aria-label="Abrir calendário"
                        aria-expanded={open}
                        onClick={() => (open ? setOpen(false) : openWith(true))}
                        className="absolute inset-y-0 left-0 flex w-9 items-center justify-center rounded-l-lg text-[color:var(--muted-foreground)] outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-primary/40 disabled:pointer-events-none"
                    >
                        <CalendarIcon className="h-4 w-4" />
                    </button>
                </div>
            </PopoverPrimitive.Anchor>
            <PopoverContent
                align="start"
                collisionPadding={8}
                aria-label="Escolher data"
                className="z-[9999] w-auto rounded-lg p-3 text-sm font-normal normal-case tracking-normal shadow-lg"
                onOpenAutoFocus={(e) => e.preventDefault()}
                onCloseAutoFocus={(e) => e.preventDefault()}
                onEscapeKeyDown={() => input.current?.focus()}
                onInteractOutside={(e) => {
                    if (wrapper.current?.contains(e.target as Node)) e.preventDefault()
                }}
            >
                <Calendar key={value} value={value} onSelect={pick} min={min} max={max} autoFocus={focusCalendar} />
                <div className="mt-2 flex justify-between border-t border-[color:var(--border)] pt-2 text-sm font-medium">
                    <button type="button" className="rounded-md px-2 py-1.5 text-[color:var(--muted-foreground)] outline-none hover:bg-[color:var(--muted)] focus-visible:ring-2 focus-visible:ring-primary/40 disabled:invisible" disabled={required || !value} onClick={() => pick("")}>
                        Limpar
                    </button>
                    <button type="button" className="rounded-md px-2 py-1.5 text-[color:var(--accent-foreground)] outline-none hover:bg-[color:var(--muted)] focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-35" disabled={!inRange(today)} onClick={() => pick(today)}>
                        Hoje
                    </button>
                </div>
            </PopoverContent>
        </PopoverPrimitive.Root>
    )
}
