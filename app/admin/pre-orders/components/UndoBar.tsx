"use client";

import { X } from "lucide-react";
import { useEffect } from "react";

const VISIBLE_MS = 8000;

export type UndoableMove = { key: number; message: string; undo?: () => void };

/** Um clique já muda a etapa, então o caminho de volta fica à mão por alguns segundos. */
export function UndoBar({ move, onDismiss }: { move: UndoableMove | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!move) return;
    const timer = window.setTimeout(onDismiss, VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [move, onDismiss]);

  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
      {move && (
        <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-xl border border-slate-600 bg-slate-900 py-1.5 pl-4 pr-1.5 text-sm font-medium text-white shadow-lg">
          <span className="min-w-0 truncate">{move.message}</span>
          {move.undo && (
            <button
              type="button"
              onClick={move.undo}
              className="h-9 flex-none rounded-lg px-3 font-bold text-blue-300 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
            >
              Desfazer
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Fechar"
            className="flex h-9 w-9 flex-none items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
