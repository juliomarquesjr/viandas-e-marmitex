"use client";

import { ProfileDialog } from "@/app/components/profile/ProfileDialog";
import {
  formatDay,
  TWO_FACTOR_CHANGED_EVENT,
  twoFactorRequest,
  type TwoFactorStatus,
} from "@/app/components/two-factor/api";
import { Button } from "@/app/components/ui/button";
import { ShieldCheck, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

const DISMISSED_KEY = "two-factor-notice-dismissed";

/** Faixa para o administrador que ainda não ativou a verificação, a partir do momento em que há data marcada. */
export function TwoFactorNotice() {
  const [requiredFrom, setRequiredFrom] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const status = await twoFactorRequest<TwoFactorStatus>("");
      setRequiredFrom(status.available && !status.enabled ? status.requiredFrom : null);
    } catch {
      setRequiredFrom(null);
    }
  }, []);

  useEffect(() => {
    if (sessionStorage.getItem(DISMISSED_KEY)) return;
    void load();
  }, [load]);

  useEffect(() => {
    window.addEventListener(TWO_FACTOR_CHANGED_EVENT, load);
    return () => window.removeEventListener(TWO_FACTOR_CHANGED_EVENT, load);
  }, [load]);

  // O diálogo fica fora da condição: ao ativar, a faixa some, mas os códigos de recuperação precisam continuar na tela
  return (
    <>
      {requiredFrom ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 lg:px-6">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <p className="min-w-0 flex-1">
            {new Date(requiredFrom) > new Date()
              ? `A partir de ${formatDay(requiredFrom)}, administradores precisam da verificação em duas etapas para entrar.`
              : "Ative a verificação em duas etapas: ela já é obrigatória para administradores e será pedida no próximo login."}
          </p>
          <Button size="sm" onClick={() => setOpen(true)}>
            Ativar agora
          </Button>
          <button
            type="button"
            aria-label="Fechar aviso"
            className="rounded p-1 hover:bg-amber-100"
            onClick={() => {
              sessionStorage.setItem(DISMISSED_KEY, "1");
              setRequiredFrom(null);
            }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
      <ProfileDialog open={open} onOpenChange={setOpen} initialSection="security" />
    </>
  );
}
