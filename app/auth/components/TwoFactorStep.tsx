"use client";

import { CodeInput } from "@/app/components/two-factor/CodeInput";
import { Button } from "@/app/components/ui/button";
import { Switch } from "@/app/components/ui/switch";
import { ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";

interface TwoFactorStepProps {
  /** E-mail de quem está entrando. */
  account: string;
  loading: boolean;
  error: string | null;
  onSubmit: (code: string, remember: boolean) => void;
  onCancel: () => void;
}

/** Segundo passo do login: código do aplicativo ou de recuperação. */
export function TwoFactorStep({ account, loading, error: lastError, onSubmit, onCancel }: TwoFactorStepProps) {
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [remember, setRemember] = useState(false);
  // O erro é do código enviado: ao trocar o tipo de código, ele deixa de valer
  const [switched, setSwitched] = useState(false);
  const error = switched ? null : lastError;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSwitched(false);
    onSubmit(code, remember);
    setCode("");
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div className="flex flex-col items-center text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <ShieldCheck className="h-7 w-7" aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-semibold tracking-tight text-[color:var(--foreground)]">Verificação em duas etapas</h1>
        <p className="mt-1.5 text-balance text-sm text-[color:var(--muted-foreground)]">
          {recovery
            ? "Digite um dos códigos de recuperação que você guardou."
            : "Digite o código de 6 dígitos do seu aplicativo autenticador."}
        </p>
        <p className="mt-1 max-w-full truncate text-sm font-medium text-[color:var(--foreground)]">{account}</p>
      </div>

      {/* Antes do código: o sexto dígito já envia o formulário */}
      <div className="flex items-center justify-between gap-4 rounded-xl border border-[color:var(--border)] px-4 py-3">
        <label htmlFor="remember-device" className="cursor-pointer text-sm text-[color:var(--foreground)]">
          Lembrar este dispositivo
          <span id="remember-device-hint" className="mt-0.5 block text-balance text-xs text-[color:var(--muted-foreground)]">
            Não ative em computador compartilhado, como o do caixa.
          </span>
        </label>
        <Switch
          id="remember-device"
          aria-label="Lembrar este dispositivo"
          aria-describedby="remember-device-hint"
          className="data-[state=unchecked]:bg-slate-400"
          checked={remember}
          onCheckedChange={setRemember}
        />
      </div>

      <CodeInput key={String(recovery)} value={code} onChange={setCode} recovery={recovery} submitOnComplete autoFocus invalid={!!error} />
      {error ? <p role="alert" className="-mt-2 text-sm text-red-600 [[data-auth-theme=dark]_&]:text-red-400">{error}</p> : null}

      <Button type="submit" size="lg" loading={loading} disabled={!code}>
        {loading ? "Verificando..." : "Entrar"}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          className="text-primary underline-offset-4 hover:underline"
          onClick={() => {
            setRecovery((current) => !current);
            setSwitched(true);
            setCode("");
          }}
        >
          {recovery ? "Usar o aplicativo" : "Usar código de recuperação"}
        </button>
        <button type="button" className="text-[color:var(--muted-foreground)] hover:underline" onClick={onCancel}>
          Voltar
        </button>
      </div>
    </form>
  );
}
