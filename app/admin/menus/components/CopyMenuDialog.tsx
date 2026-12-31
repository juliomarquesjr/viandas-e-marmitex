"use client";

import { Button } from "@/app/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/app/components/ui/dialog";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { Copy } from "lucide-react";
import { useState } from "react";
import { dishLines, longDay, type MenuOverview } from "../lib";

interface Props {
  source: MenuOverview;
  suggestedDay: string;
  /** Dias que já têm cardápio: copiar para eles troca os itens. */
  taken: (day: string) => boolean;
  onClose: () => void;
  onConfirm: (day: string) => void;
}

/** Para qual dia vai a cópia. Os itens abrem no painel, e nada muda para o cliente até publicar. */
export function CopyMenuDialog({ source, suggestedDay, taken, onClose, onConfirm }: Props) {
  const [day, setDay] = useState(suggestedDay);
  const same = day === source.date;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            <Copy className="h-5 w-5" aria-hidden="true" />
            Copiar para outro dia
          </DialogTitle>
          <DialogDescription>
            {longDay(source.date)}: {dishLines(source).main}
          </DialogDescription>
        </DialogHeader>
        <div className="px-6 py-5">
          <Label htmlFor="menu-copy-day" className="mb-1.5 block text-sm font-semibold">
            Para o dia
          </Label>
          <Input id="menu-copy-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} className="min-h-[44px]" />
          {day && (
            <p className="mt-1.5 text-sm text-[color:var(--muted-foreground-strong)]">
              {same ? "Escolha um dia diferente do original." : taken(day) ? `${longDay(day)} já tem cardápio. A cópia troca os itens dele quando você salvar.` : longDay(day)}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" className="min-h-[44px]" disabled={!day || same} onClick={() => onConfirm(day)}>
            Copiar e revisar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
