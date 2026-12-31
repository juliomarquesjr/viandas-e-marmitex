"use client";

import { errorMessage, twoFactorRequest } from "@/app/components/two-factor/api";
import { useToast } from "@/app/components/Toast";
import { Input } from "@/app/components/ui/input";
import { Switch } from "@/app/components/ui/switch";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

interface Policy {
  requiredFrom: string | null;
}

const DEFAULT_ADAPTATION_DAYS = 30;

/** Dia (AAAA-MM-DD) no horário de Brasília. */
const toDay = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/** Aba "Segurança": exigência da verificação em duas etapas para administradores. Salva na hora. */
export function SecurityTab() {
  const { showToast } = useToast();
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    twoFactorRequest<Policy>("/policy")
      .then(setPolicy)
      .catch((error) => showToast(errorMessage(error), "error"));
  }, [showToast]);

  const save = async (requiredFrom: string | null) => {
    setSaving(true);
    try {
      setPolicy(await twoFactorRequest<Policy>("/policy", "PUT", { requiredFrom }));
      showToast("Ajuste salvo", "success");
    } catch (error) {
      showToast(errorMessage(error), "error");
    } finally {
      setSaving(false);
    }
  };

  if (!policy) {
    return (
      <div className="flex items-center gap-2 px-8 py-10 text-sm text-[color:var(--muted-foreground)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
      </div>
    );
  }

  const day = policy.requiredFrom ? toDay(new Date(policy.requiredFrom)) : "";

  return (
    <div className="flex flex-col gap-5 px-4 py-5 lg:px-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <label htmlFor="require-2fa" className="text-sm font-semibold text-[color:var(--foreground)]">
            Exigir verificação em duas etapas dos administradores
          </label>
          <p className="mt-0.5 text-sm text-[color:var(--muted-foreground)]">
            Vale para o login por senha e pelo rosto. Quem ainda não tiver cadastrado faz o cadastro na própria tela de
            login, sem perder o acesso. Para os outros usuários, é sempre opcional.
          </p>
        </div>
        <Switch
          id="require-2fa"
          checked={!!policy.requiredFrom}
          disabled={saving}
          onCheckedChange={(on) =>
            save(on ? toDay(new Date(Date.now() + DEFAULT_ADAPTATION_DAYS * 24 * 60 * 60 * 1000)) : null)
          }
        />
      </div>
      {policy.requiredFrom ? (
        <div className="max-w-56">
          <label htmlFor="require-2fa-from" className="mb-1.5 block text-sm font-medium text-[color:var(--foreground)]">
            Exigir a partir de
          </label>
          <Input
            key={day}
            id="require-2fa-from"
            type="date"
            defaultValue={day}
            disabled={saving}
            onBlur={(event) => {
              if (event.target.value && event.target.value !== day) void save(event.target.value);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
