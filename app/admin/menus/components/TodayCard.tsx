"use client";

import { Button } from "@/app/components/ui/button";
import { Copy, Eye, Lock, MessageCircle, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { longDay, type MenuOverview } from "../lib";

interface Props {
  today: string;
  menu: MenuOverview | undefined;
  publishing: boolean;
  onEdit: () => void;
  onCopy: () => void;
  onPublish: () => void;
  onSend: () => void;
  onDelete: () => void;
}

const action =
  "inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-current px-4 text-sm font-bold transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current focus-visible:ring-offset-2 focus-visible:ring-offset-transparent disabled:opacity-60";

/** O cardápio de hoje, grande: é o que o cliente está vendo agora (ou o que falta publicar). */
export function TodayCard({ today, menu, publishing, onEdit, onCopy, onPublish, onSend, onDelete }: Props) {
  const heading = (
    <h2 id="menus-today" className="text-lg font-bold sm:text-xl">
      Hoje, {longDay(today)}
    </h2>
  );

  if (!menu) {
    return (
      <section aria-labelledby="menus-today" className="flex h-full flex-col justify-center gap-4 rounded-2xl border-2 border-dashed border-[color:var(--border-dark)] bg-[color:var(--card)] p-6 text-[color:var(--foreground)]">
        {heading}
        <div>
          <p className="text-2xl font-bold">Ainda sem cardápio</p>
          <p className="mt-1 text-sm text-[color:var(--muted-foreground-strong)]">O cliente lê “O cardápio de hoje ainda não foi publicado” e só consulta os anteriores.</p>
        </div>
        <Button type="button" className="min-h-[44px] self-start font-bold" onClick={onEdit}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Criar o de hoje
        </Button>
      </section>
    );
  }

  const published = menu.status === "published";
  const tone = published ? "faturado" : "pronto";
  const solid = { background: `var(--state-${tone}-solid)`, color: `var(--state-${tone}-on)` };
  const inverse = { background: `var(--state-${tone}-on)`, color: `var(--state-${tone}-solid)` };
  const [first, ...others] = menu.sections;
  // com poucos pratos eles ficam bem grandes; uma lista longa usa duas colunas para não esticar a tela
  const few = (first?.items.length ?? 0) <= 3;

  return (
    <section aria-labelledby="menus-today" className="flex h-full flex-col justify-between gap-6 rounded-2xl p-5 sm:p-7" style={solid}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {heading}
        <span className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-bold" style={inverse}>
          {published ? <Eye className="h-4 w-4" aria-hidden="true" /> : <Lock className="h-4 w-4" aria-hidden="true" />}
          {published ? "Cliente vendo agora" : "Rascunho, só você vê"}
        </span>
      </div>

      {first ? (
        <div className={`grid gap-x-8 gap-y-6 ${others.length > 0 ? "sm:grid-cols-2" : ""}`}>
          <div className="min-w-0">
            <h3 className="mb-2 text-sm font-bold">{first.name}</h3>
            <ul className={`break-words font-bold ${few ? "space-y-2 text-2xl leading-tight sm:text-[28px]" : `grid gap-x-8 gap-y-1.5 text-lg leading-snug ${others.length === 0 ? "sm:grid-cols-2" : ""}`}`}>
              {first.items.map((name, i) => (
                <li key={i}>{name}</li>
              ))}
            </ul>
          </div>
          {others.length > 0 && (
            <div className="min-w-0 space-y-4">
              {others.map((section, si) => (
                <div key={si}>
                  <h3 className="mb-2 text-sm font-bold">{section.name}</h3>
                  <ul className="space-y-1.5 break-words text-[17px] leading-snug">
                    {section.items.map((name, i) => (
                      <li key={i}>{name}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="text-lg font-bold">Rascunho sem itens. Edite para escolher os pratos.</p>
      )}

      <div className="flex flex-wrap gap-2.5">
        {published ? (
          <button type="button" className={action} style={inverse} onClick={onSend}>
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            Enviar para todos
          </button>
        ) : (
          first && (
            <button type="button" className={action} style={inverse} onClick={onPublish} disabled={publishing}>
              <Send className="h-4 w-4" aria-hidden="true" />
              {publishing ? "Publicando..." : "Publicar agora"}
            </button>
          )
        )}
        <button type="button" className={action} onClick={onEdit}>
          <Pencil className="h-4 w-4" aria-hidden="true" />
          Editar
        </button>
        {first && (
          <button type="button" className={action} onClick={onCopy}>
            <Copy className="h-4 w-4" aria-hidden="true" />
            Copiar para outro dia
          </button>
        )}
        {!published && (
          <button type="button" className={action} onClick={onDelete}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Excluir rascunho
          </button>
        )}
      </div>
    </section>
  );
}
