"use client";

import { Button } from "@/app/components/ui/button";
import { customerVisibility } from "@/lib/daily-menu";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { dayNumber, dishLines, longDay, visibilityText, weekdayShort, type MenuOverview } from "../lib";
import { StatusPill } from "./StatusPill";

interface Props {
  days: string[];
  today: string;
  daysAhead: number;
  byDay: Map<string, MenuOverview>;
  publishing: string | null;
  /** Dia aberto no painel de montagem. */
  active: string | null;
  onEdit: (day: string) => void;
  onPublish: (day: string) => void;
  onDelete: (day: string) => void;
}

/** Os dias logo depois de hoje: o que já está pronto e o que falta montar. */
export function NextDays({ days, today, daysAhead, byDay, publishing, active, onEdit, onPublish, onDelete }: Props) {
  return (
    <section aria-labelledby="menus-next" className="flex h-full flex-col gap-2.5">
      <h2 id="menus-next" className="text-lg font-bold text-[color:var(--foreground)]">
        Próximos dias para preparar
      </h2>
      {days.map((day) => {
        const menu = byDay.get(day);
        const draft = menu?.status === "draft";
        const lines = menu && dishLines(menu);
        return (
          <article
            key={day}
            aria-label={longDay(day)}
            className={`flex flex-1 flex-wrap items-center gap-x-3.5 gap-y-3 rounded-2xl border bg-[color:var(--card)] px-4 py-3.5 text-[color:var(--foreground)] ${active === day ? "border-primary ring-1 ring-primary" : "border-[color:var(--border-dark)]"}`}
            style={draft && active !== day ? { borderColor: "var(--state-pronto)" } : undefined}
          >
            <div className="w-11 flex-none text-center">
              <p className="text-sm font-bold text-[color:var(--muted-foreground-strong)]">{weekdayShort(day)}</p>
              <p className="text-[26px] font-bold leading-none">{dayNumber(day)}</p>
            </div>
            <div className="min-w-0 flex-1 basis-40">
              {menu && lines ? (
                <>
                  <div className="mb-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <StatusPill status={menu.status} />
                    {customerVisibility(menu, today, daysAhead) !== "visible" && (
                      <span className="text-[13px] font-bold text-[color:var(--muted-foreground-strong)]">{visibilityText(menu, today, daysAhead)}</span>
                    )}
                  </div>
                  <p className="line-clamp-2 break-words text-base font-bold leading-snug">{lines.main}</p>
                  {lines.rest && <p className="mt-0.5 line-clamp-2 break-words text-sm text-[color:var(--muted-foreground-strong)]">{lines.rest}</p>}
                </>
              ) : (
                <>
                  <p className="text-base font-bold leading-snug">Nada montado</p>
                  <p className="mt-0.5 text-sm text-[color:var(--muted-foreground-strong)]">O cliente não encontra cardápio neste dia</p>
                </>
              )}
            </div>
            <div className="ml-auto flex gap-2">
              {draft && (
                <Button type="button" variant="outline" className="min-h-[44px] w-11 px-0" style={{ color: "var(--state-cobrar-fg)" }} onClick={() => onDelete(day)} aria-label={`Excluir o rascunho de ${longDay(day)}`} title="Excluir rascunho">
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
              {!menu ? (
                <Button type="button" className="min-h-[44px] font-bold" onClick={() => onEdit(day)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Criar
                </Button>
              ) : draft && menu.itemCount > 0 ? (
                <>
                  <Button type="button" variant="outline" className="min-h-[44px] w-11 px-0" onClick={() => onEdit(day)} aria-label={`Editar ${longDay(day)}`}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button type="button" className="min-h-[44px] font-bold" onClick={() => onPublish(day)} loading={publishing === day}>
                    {publishing !== day && <Check className="h-4 w-4" aria-hidden="true" />}
                    Publicar
                  </Button>
                </>
              ) : (
                <Button type="button" variant="outline" className="min-h-[44px] font-bold" onClick={() => onEdit(day)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Editar
                </Button>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
