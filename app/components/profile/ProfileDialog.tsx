"use client";

import { Dialog, DialogClose, DialogOverlay, DialogPortal } from "@/app/components/ui/dialog";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { ProfilePanel, type ProfileSectionId } from "./ProfilePanel";

interface ProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSection?: ProfileSectionId;
}

/** "Meu perfil" de quem está logado: painel lateral com o crachá, sobre qualquer tela do painel e do PDV. */
export function ProfileDialog({ open, onOpenChange, initialSection = "data" }: ProfileDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay />
        {/* Um clique fora não fecha: os códigos de recuperação só aparecem uma vez */}
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onInteractOutside={(event) => event.preventDefault()}
          className="fixed right-0 top-0 z-[61] flex h-dvh w-full max-w-[540px] flex-col bg-[color:var(--background)] text-[color:var(--foreground)] shadow-2xl duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right motion-reduce:animate-none"
        >
          <div className="flex shrink-0 items-center justify-between py-2 pl-4 pr-2 sm:pl-6 sm:pr-3">
            <DialogPrimitive.Title className="text-lg font-semibold">Meu perfil</DialogPrimitive.Title>
            <DialogClose className="flex h-11 w-11 items-center justify-center rounded-lg text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <X className="h-5 w-5" aria-hidden />
              <span className="sr-only">Fechar</span>
            </DialogClose>
          </div>
          <ProfilePanel initialSection={initialSection} onClose={() => onOpenChange(false)} />
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
