"use client";

import { CodeInput } from "@/app/components/two-factor/CodeInput";
import { Button } from "@/app/components/ui/button";
import { useState, type FormEvent } from "react";

interface TwoFactorStepProps {
  loading: boolean;
  error: string | null;
  onSubmit: (code: string, remember: boolean) => void;
  onCancel: () => void;
}

/** Segundo passo do login: código do aplicativo ou de recuperação. */
export function TwoFactorStep({ loading, error, onSubmit, onCancel }: TwoFactorStepProps) {
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [remember, setRemember] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(code, remember);
    setCode("");
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[color:var(--foreground)]">Verificação em duas etapas</h1>
        <p className="mt-1 text-[13px] text-[color:var(--muted-foreground)]">
          {recovery
            ? "Digite um dos códigos de recuperação que você guardou."
            : "Digite o código que aparece no seu aplicativo autenticador."}
        </p>
      </div>

      {/* Antes do código: o sexto dígito já envia o formulário */}
      <label className="flex items-start gap-2.5 text-sm text-[color:var(--foreground)]">
        <input
          type="checkbox"
          checked={remember}
          onChange={(event) => setRemember(event.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[color:var(--primary)]"
        />
        <span>
          Lembrar este dispositivo
          <span className="block text-xs text-[color:var(--muted-foreground)]">
            Não marque em computador compartilhado, como o do caixa.
          </span>
        </span>
      </label>

      <CodeInput key={String(recovery)} value={code} onChange={setCode} recovery={recovery} submitOnComplete autoFocus />
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}

      <Button type="submit" size="lg" loading={loading} disabled={!code}>
        {loading ? "Verificando..." : "Entrar"}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          className="text-primary underline-offset-4 hover:underline"
          onClick={() => {
            setRecovery((current) => !current);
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
