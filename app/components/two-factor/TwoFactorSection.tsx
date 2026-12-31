"use client";

import { Button } from "@/app/components/ui/button";
import { KeyRound, Loader2, MonitorSmartphone } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { errorMessage, formatDay, TWO_FACTOR_CHANGED_EVENT, twoFactorRequest, type TwoFactorStatus } from "./api";
import { CodeOrRecoveryInput } from "./CodeInput";
import { RecoveryCodes } from "./RecoveryCodes";
import { SecurityRow } from "./SecurityRow";
import { TwoFactorSetup } from "./TwoFactorSetup";

type Action = "disable" | "recovery-codes";

const ACTION_TEXT: Record<Action, { title: string; button: string }> = {
  disable: { title: "Digite um código para desativar", button: "Desativar" },
  "recovery-codes": { title: "Digite um código para gerar novos códigos de recuperação", button: "Gerar códigos" },
};

const STEPS = ["Instale o Google Authenticator no celular", "Leia o QR code que vamos mostrar", "Digite o código de 6 dígitos"];

const notifyChange = () => void window.dispatchEvent(new Event(TWO_FACTOR_CHANGED_EVENT));

const Card = ({ children }: { children: ReactNode }) => (
  <section className="rounded-xl border border-[color:var(--border)] p-4">{children}</section>
);

/** Verificação em duas etapas da própria conta: ativar, desativar, dispositivos lembrados e códigos. */
export function TwoFactorSection({ refreshKey }: { refreshKey: number }) {
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [settingUp, setSettingUp] = useState(false);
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
  }, [reload, refreshKey]);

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

  const closeAction = () => {
    setAction(null);
    setCode("");
    setError(null);
  };

  const confirmAction = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const chosen = action;
      setCode("");
      const result = await twoFactorRequest<{ recoveryCodes?: string[] }>(`/${chosen}`, "POST", { code });
      setAction(null);
      if (result.recoveryCodes) setNewCodes(result.recoveryCodes);
      else notifyChange();
      await reload();
    });
  };

  const errorLine = error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null;

  if (!status) {
    return errorLine ?? <Loader2 className="h-5 w-5 animate-spin text-[color:var(--muted-foreground)]" />;
  }
  if (!status.available) {
    return (
      <Card>
        <p className="text-sm text-[color:var(--muted-foreground)]">
          A verificação em duas etapas ainda não está disponível neste sistema.
        </p>
      </Card>
    );
  }
  if (newCodes) {
    return (
      <Card>
        <RecoveryCodes codes={newCodes} onDone={() => setNewCodes(null)} />
      </Card>
    );
  }
  if (settingUp) {
    const finish = () => {
      setSettingUp(false);
      void reload();
    };
    return (
      <Card>
        <TwoFactorSetup onEnabled={notifyChange} onDone={finish} onCancel={finish} />
      </Card>
    );
  }
  if (action) {
    return (
      <Card>
        <form onSubmit={confirmAction} className="flex flex-col gap-4">
          <p className="text-sm font-medium text-[color:var(--foreground)]">{ACTION_TEXT[action].title}</p>
          <CodeOrRecoveryInput value={code} onChange={setCode} autoFocus />
          {errorLine}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={closeAction}>
              Voltar
            </Button>
            <Button type="submit" variant={action === "disable" ? "destructive" : "default"} loading={busy}>
              {ACTION_TEXT[action].button}
            </Button>
          </div>
        </form>
      </Card>
    );
  }

  const { enabled, requiredFrom } = status;
  const required = !!requiredFrom && new Date(requiredFrom) <= new Date();

  return (
    <>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-60">
            <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[color:var(--foreground)]">
              Verificação em duas etapas
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  enabled ? "bg-emerald-100 text-emerald-700" : "bg-[color:var(--muted)] text-[color:var(--muted-foreground-strong)]"
                }`}
              >
                {enabled ? "Ativada" : "Desativada"}
              </span>
            </h3>
            <p className="mt-1 text-sm text-[color:var(--muted-foreground)]">
              {enabled
                ? "Ao entrar com senha ou rosto, o sistema pede um código do seu celular."
                : "Mesmo que descubram sua senha, ninguém entra sem o código do seu celular."}
            </p>
          </div>
          {enabled && !required ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setAction("disable")}>
              Desativar
            </Button>
          ) : null}
        </div>

        {enabled ? null : (
          <>
            <ol className="mt-4 grid gap-3 sm:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step} className="flex items-start gap-2 text-xs text-[color:var(--foreground)]">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
            <Button type="button" className="mt-4" onClick={() => setSettingUp(true)}>
              Ativar agora
            </Button>
          </>
        )}
        {requiredFrom ? (
          <p className="mt-3 text-xs text-[color:var(--muted-foreground)]">{requirementText(enabled, required, requiredFrom)}</p>
        ) : null}
      </Card>

      {errorLine}

      {enabled ? (
        <div className="divide-y divide-[color:var(--border)] rounded-xl border border-[color:var(--border)]">
          <SecurityRow
            icon={KeyRound}
            title="Códigos de recuperação"
            text={status.recoveryCodesLeft === 1 ? "Resta 1 código" : `Restam ${status.recoveryCodesLeft} códigos`}
            alert={status.recoveryCodesLeft < 3}
            action={
              <Button type="button" variant="outline" size="sm" onClick={() => setAction("recovery-codes")}>
                Gerar novos
              </Button>
            }
          />
          {status.devices.length === 0 ? (
            <SecurityRow
              icon={MonitorSmartphone}
              title="Nenhum dispositivo lembrado"
              text={`Ative “Lembrar este dispositivo” ao entrar para não digitar o código por ${status.trustedDays} dias`}
            />
          ) : (
            status.devices.map((device) => (
              <SecurityRow
                key={device.id}
                icon={MonitorSmartphone}
                title={`${device.label}${device.current ? " (este)" : ""}`}
                text={`Último uso em ${formatDay(device.lastUsedAt)}, lembrado até ${formatDay(device.expiresAt)}`}
                action={
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => forget(device.id)}>
                    Esquecer
                  </Button>
                }
              />
            ))
          )}
          {status.devices.length > 1 ? (
            <div className="px-4 py-2">
              <Button type="button" variant="link" size="sm" className="px-0" disabled={busy} onClick={() => forget()}>
                Esquecer todos os dispositivos
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function requirementText(enabled: boolean, required: boolean, requiredFrom: string): string {
  if (required) {
    return enabled
      ? "Obrigatória para administradores, por isso não pode ser desativada. Trocou de celular? Peça a outro administrador para redefinir a sua verificação."
      : "Já é obrigatória para administradores e será pedida no próximo login.";
  }
  const day = formatDay(requiredFrom);
  return enabled
    ? `Você pode desativar antes de ${day}. A partir dessa data, ela é obrigatória para administradores.`
    : `A partir de ${day}, ela é obrigatória para administradores.`;
}
