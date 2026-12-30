"use client";

import { Button } from "@/app/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/app/components/ui/dialog";
import { User } from "lucide-react";
import { useEffect, useState } from "react";
import { ProfileDataTab } from "./ProfileDataTab";
import { SecurityTab } from "./SecurityTab";

type ProfileTab = "data" | "security";

const TABS: { id: ProfileTab; label: string }[] = [
  { id: "data", label: "Meus dados" },
  { id: "security", label: "Segurança" },
];

interface ProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: ProfileTab;
}

/** "Meu perfil" de quem está logado, no painel e no PDV: dados pessoais, senha e verificação em duas etapas. */
export function ProfileDialog({ open, onOpenChange, initialTab = "data" }: ProfileDialogProps) {
  const [tab, setTab] = useState<ProfileTab>(initialTab);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Um clique fora não fecha: os códigos de recuperação só aparecem uma vez */}
      <DialogContent
        className="flex max-h-[90dvh] flex-col sm:max-w-2xl"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            <User className="h-5 w-5" />
            Meu perfil
          </DialogTitle>
          <DialogDescription>Seus dados e a segurança da sua conta</DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto bg-[color:var(--card)] px-6 py-5">
          <div role="tablist" aria-label="Seções do perfil" className="mb-5 flex gap-1 rounded-xl bg-[color:var(--muted)] p-1">
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`profile-tab-${id}`}
                aria-selected={tab === id}
                aria-controls={`profile-panel-${id}`}
                onClick={() => setTab(id)}
                className={`min-h-[40px] flex-1 rounded-lg px-3 text-sm transition-colors ${
                  tab === id
                    ? "bg-[color:var(--card)] font-semibold text-[color:var(--foreground)] shadow-sm"
                    : "font-medium text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {/* As duas abas ficam montadas para trocar de aba não perder o que está em andamento */}
          <div role="tabpanel" id="profile-panel-data" aria-labelledby="profile-tab-data" hidden={tab !== "data"}>
            <ProfileDataTab />
          </div>
          <div role="tabpanel" id="profile-panel-security" aria-labelledby="profile-tab-security" hidden={tab !== "security"}>
            <SecurityTab />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
