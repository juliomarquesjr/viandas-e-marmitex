"use client";

import { Button } from "@/app/components/ui/button";
import { ChevronLeft, ChevronRight, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { dayNumber, dishLines, longDay, visibilityText, weekdayLong, weekRange, type MenuOverview } from "../lib";
import { StatusPill } from "./StatusPill";

interface Props {
  monday: string;
  /** Os dias a mostrar: na semana atual, os que não estão no destaque nem nos próximos dias. */
  days: string[];
  isThisWeek: boolean;
  today: string;
  daysAhead: number;
  byDay: Map<string, MenuOverview>;
  publishing: string | null;
  active: string | null;
  onEdit: (day: string) => void;
  onCopy: (day: string) => void;
  onPublish: (day: string) => void;
  onDelete: (day: string) => void;
  onWeek: (delta: number) => void;
  onThisWeek: () => void;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace("-feira", "");

/** A semana escolhida, um cartão por dia com os pratos à vista. */
export function WeekCards({ monday, days, isThisWeek, today, daysAhead, byDay, publishing, active, onEdit, onCopy, onPublish, onDelete, onWeek, onThisWeek }: Props) {
  return (
    <section aria-labelledby="menus-week" className="space-y-3 text-[color:var(--foreground)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="menus-week" className="text-lg font-bold">
            Semana de {weekRange(monday)}
          </h2>
          <p className="text-sm text-[color:var(--muted-foreground-strong)]">{isThisWeek ? "Os outros dias desta semana" : "Todos os dias da semana"}</p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="min-h-[44px] w-11 px-0" onClick={() => onWeek(-1)} aria-label="Semana anterior">
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" className="min-h-[44px] font-bold" onClick={onThisWeek} disabled={isThisWeek}>
            Esta semana
          </Button>
          <Button type="button" variant="outline" className="min-h-[44px] w-11 px-0" onClick={() => onWeek(1)} aria-label="Próxima semana">
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-3">
        {days.map((day) => {
          const menu = byDay.get(day);
          const lines = menu && dishLines(menu);
          return (
            <article
              key={day}
              aria-label={longDay(day)}
              className={`flex flex-col gap-2 rounded-2xl border bg-[color:var(--card)] p-4 ${active === day ? "border-primary ring-1 ring-primary" : menu ? "border-[color:var(--border-dark)]" : "border-dashed border-[color:var(--border-dark)]"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-bold">
                  {cap(weekdayLong(day))}, {dayNumber(day)}
                </h3>
                <StatusPill status={menu?.status ?? "none"} />
              </div>
              {menu && lines ? (
                <>
                  <p className="line-clamp-3 break-words text-base font-bold leading-snug">{lines.main}</p>
                  {lines.rest && <p className="line-clamp-3 break-words text-sm leading-relaxed text-[color:var(--muted-foreground-strong)]">{lines.rest}</p>}
                  {day > today && <p className="text-[13px] font-bold text-[color:var(--muted-foreground-strong)]">{visibilityText(menu, today, daysAhead)}</p>}
                </>
              ) : (
                <p className="text-sm text-[color:var(--muted-foreground-strong)]">Nenhum prato montado para este dia.</p>
              )}
              <div className="mt-auto flex flex-wrap gap-2 pt-1.5">
                {!menu ? (
                  <Button type="button" variant="outline" className="min-h-[44px] font-bold" onClick={() => onEdit(day)}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Criar
                  </Button>
                ) : (
                  <>
                    {menu.status === "draft" && menu.itemCount > 0 ? (
                      <Button type="button" className="min-h-[44px] font-bold" onClick={() => onPublish(day)} loading={publishing === day}>
                        Publicar
                      </Button>
                    ) : (
                      menu.itemCount > 0 && (
                        <Button type="button" variant="outline" className="min-h-[44px] px-3 font-bold" onClick={() => onCopy(day)}>
                          <Copy className="h-4 w-4" aria-hidden="true" />
                          Copiar para outro dia
                        </Button>
                      )
                    )}
                    <Button type="button" variant="outline" className="min-h-[44px] px-3 font-bold" onClick={() => onEdit(day)}>
                      {menu.status === "draft" && <Pencil className="h-4 w-4" aria-hidden="true" />}
                      Editar
                    </Button>
                    {menu.status === "draft" && (
                      <Button type="button" variant="outline" className="min-h-[44px] w-11 px-0" style={{ color: "var(--state-cobrar-fg)" }} onClick={() => onDelete(day)} aria-label={`Excluir o rascunho de ${longDay(day)}`} title="Excluir rascunho">
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
