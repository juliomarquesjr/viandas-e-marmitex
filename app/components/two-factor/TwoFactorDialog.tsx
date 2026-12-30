"use client";

import { Button } from "@/app/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/app/components/ui/dialog";
import { Loader2, MonitorSmartphone, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { errorMessage, formatDay, TWO_FACTOR_CHANGED_EVENT, twoFactorRequest, type TwoFactorStatus } from "./api";
import { CodeInput } from "./CodeInput";
import { RecoveryCodes } from "./RecoveryCodes";
import { TwoFactorSetup } from "./TwoFactorSetup";

type Action = "disable" | "recovery-codes";

const ACTION_TEXT: Record<Action, { title: string; button: string }> = {
  disable: { title: "Digite um código para desativar", button: "Desativar" },
  "recovery-codes": { title: "Digite um código para gerar novos códigos de recuperação", button: "Gerar códigos" },
};

/** "Verificação em duas etapas" da própria conta: ativar, dispositivos lembrados, códigos e desativar. */
export function TwoFactorDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col p-0 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            <ShieldCheck className="h-5 w-5" />
            Verificação em duas etapas
          </DialogTitle>
          <DialogDescription>Vale para o login por senha e pelo rosto.</DialogDescription>
        </DialogHeader>
        <div className="overflow-y-auto bg-[color:var(--card)] px-6 py-5">
          <TwoFactorPanel onClose={() => onOpenChange(false)} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TwoFactorPanel({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [code, setCode] = useState("");
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setStatus(await twoFactorRequest<TwoFactorStatus>(""));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const forget = (id?: string) =>
    run(async () => {
      await twoFactorRequest(`/devices${id ? `?id=${encodeURIComponent(id)}` : ""}`, "DELETE");
      await reload();
    });

  const confirmAction = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const chosen = action;
      setCode("");
      const result = await twoFactorRequest<{ recoveryCodes?: string[] }>(`/${chosen}`, "POST", { code });
      setAction(null);
      if (result.recoveryCodes) setNewCodes(result.recoveryCodes);
      else window.dispatchEvent(new Event(TWO_FACTOR_CHANGED_EVENT));
      await reload();
    });
  };

  const errorLine = error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null;

  if (!status) {
    return errorLine ?? <Loader2 className="h-5 w-5 animate-spin text-[color:var(--muted-foreground)]" />;
  }
  if (!status.available) {
    return <p className="text-sm text-[color:var(--muted-foreground)]">Este recurso ainda não está disponível neste sistema.</p>;
  }
  if (newCodes) return <RecoveryCodes codes={newCodes} onDone={() => setNewCodes(null)} />;
  if (!status.enabled) {
    return (
      <TwoFactorSetup
        onEnabled={() => void window.dispatchEvent(new Event(TWO_FACTOR_CHANGED_EVENT))}
        onDone={onClose}
      />
    );
  }

  if (action) {
    return (
      <form onSubmit={confirmAction} className="flex flex-col gap-4">
        <p className="text-sm font-medium text-[color:var(--foreground)]">{ACTION_TEXT[action].title}</p>
        <CodeInput value={code} onChange={setCode} label="Código do aplicativo ou de recuperação" recovery autoFocus />
        {errorLine}
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" onClick={() => { setAction(null); setError(null); }}>
            Voltar
          </Button>
          <Button type="submit" variant={action === "disable" ? "destructive" : "default"} loading={busy}>
            {ACTION_TEXT[action].button}
          </Button>
        </div>
      </form>
    );
  }

  const required = !!status.requiredFrom && new Date(status.requiredFrom) <= new Date();

  return (
    <div className="flex flex-col gap-5">
      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
        <ShieldCheck className="h-4 w-4" /> Ativada
      </p>

      <section>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[color:var(--foreground)]">Dispositivos lembrados</h3>
          {status.devices.length > 1 ? (
            <Button type="button" variant="link" size="sm" className="px-0" disabled={busy} onClick={() => forget()}>
              Esquecer todos
            </Button>
          ) : null}
        </div>
        {status.devices.length === 0 ? (
          <p className="mt-1 text-sm text-[color:var(--muted-foreground)]">
            Nenhum. Marque “Lembrar este dispositivo” ao entrar para não digitar o código por {status.trustedDays} dias.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-[color:var(--border)]">
            {status.devices.map((device) => (
              <li key={device.id} className="flex items-center gap-3 py-2.5">
                <MonitorSmartphone className="h-5 w-5 shrink-0 text-[color:var(--muted-foreground)]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[color:var(--foreground)]">
                    {device.label}
                    {device.current ? " (este)" : ""}
                  </p>
                  <p className="text-xs text-[color:var(--muted-foreground)]">
                    Último uso em {formatDay(device.lastUsedAt)}, lembrado até {formatDay(device.expiresAt)}
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => forget(device.id)}>
                  Esquecer
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[color:var(--foreground)]">Códigos de recuperação</h3>
          <p className={`text-sm ${status.recoveryCodesLeft < 3 ? "text-red-600" : "text-[color:var(--muted-foreground)]"}`}>
            {status.recoveryCodesLeft === 1 ? "Resta 1 código" : `Restam ${status.recoveryCodesLeft} códigos`}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setAction("recovery-codes")}>
          Gerar novos
        </Button>
      </section>

      {errorLine}
      {required ? (
        <p className="text-xs text-[color:var(--muted-foreground)]">
          Obrigatória para administradores, por isso não pode ser desativada. Trocou de celular? Peça a outro
          administrador para redefinir a sua verificação.
        </p>
      ) : (
        <Button type="button" variant="outline" onClick={() => setAction("disable")}>
          Desativar
        </Button>
      )}
    </div>
  );
}
