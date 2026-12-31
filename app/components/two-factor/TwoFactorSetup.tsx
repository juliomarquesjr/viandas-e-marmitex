"use client";

import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { errorMessage, twoFactorRequest } from "./api";
import { CodeInput } from "./CodeInput";
import { RecoveryCodes } from "./RecoveryCodes";

interface TwoFactorSetupProps {
  /** Cadastro obrigatório no login: quem ainda não tem sessão se identifica com o que acabou de informar. */
  credentials?: { email: string; password: string };
  /** Chamado assim que a verificação passa a valer, antes de mostrar os códigos de recuperação. */
  onEnabled?: (code: string) => Promise<void> | void;
  onDone: () => void;
  /** Mostra "Cancelar" enquanto a verificação ainda não vale. */
  onCancel?: () => void;
}

interface SetupData {
  qrCode: string;
  secret: string;
}

export function TwoFactorSetup({ credentials, onEnabled, onDone, onCancel }: TwoFactorSetupProps) {
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<SetupData | null>(null);
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startedRef = useRef(false);

  const start = async (body: { email?: string; password: string }) => {
    setLoading(true);
    setError(null);
    try {
      setSetup(await twoFactorRequest<SetupData>("/setup", "POST", body));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  // No login a senha já foi informada: vai direto ao QR code. A ref evita gerar dois segredos no modo estrito.
  useEffect(() => {
    if (!credentials || startedRef.current) return;
    startedRef.current = true;
    void start(credentials);
  }, [credentials]);

  const enable = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const result = await twoFactorRequest<{ recoveryCodes: string[] }>("/enable", "POST", { ...credentials, code });
      // Os códigos vão para a tela antes de qualquer outra coisa: eles só existem nesta resposta
      setRecoveryCodes(result.recoveryCodes);
      await onEnabled?.(code);
    } catch (err) {
      setError(errorMessage(err));
      setCode("");
    } finally {
      setLoading(false);
    }
  };

  const errorLine = error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null;

  const cancelButton = onCancel ? (
    <Button type="button" variant="ghost" onClick={onCancel}>
      Cancelar
    </Button>
  ) : null;

  if (recoveryCodes) return <RecoveryCodes codes={recoveryCodes} onDone={onDone} />;

  if (setup) {
    return (
      <form onSubmit={enable} className="flex flex-col gap-4">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-[color:var(--muted-foreground)]">
          <li>Abra o Google Authenticator (ou outro aplicativo autenticador) no celular.</li>
          <li>Toque em adicionar e leia o QR code abaixo.</li>
          <li>Digite o código de 6 dígitos que aparecer.</li>
        </ol>
        <div className="flex flex-col items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qrCode} alt="QR code para o aplicativo autenticador" width={180} height={180} className="rounded-lg bg-white p-1" />
          <details className="text-center text-xs text-[color:var(--muted-foreground)]">
            <summary className="cursor-pointer py-1">Não consegue ler o QR code?</summary>
            <p className="mt-1">Digite esta chave no aplicativo:</p>
            <p className="mt-1 select-all break-all font-mono text-[color:var(--foreground)]">
              {setup.secret.match(/.{1,4}/g)?.join(" ")}
            </p>
          </details>
        </div>
        <CodeInput value={code} onChange={setCode} submitOnComplete autoFocus />
        {errorLine}
        <Button type="submit" size="lg" loading={loading} disabled={code.length !== 6}>
          Ativar
        </Button>
        {cancelButton}
      </form>
    );
  }

  if (credentials) {
    return error ? (
      <div className="flex flex-col gap-4">
        {errorLine}
        {cancelButton}
      </div>
    ) : (
      <p className="flex items-center gap-2 text-sm text-[color:var(--muted-foreground)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Preparando o QR code…
      </p>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void start({ password });
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-sm text-[color:var(--muted-foreground)]">
        Além da senha ou do rosto, o sistema passa a pedir um código do seu celular. Para começar, confirme sua senha.
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="two-factor-password" className="text-sm font-medium text-[color:var(--foreground)]">
          Senha
        </label>
        <Input
          id="two-factor-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="border-[color:var(--border-dark)] bg-[color:var(--card)] text-[color:var(--foreground)]"
          autoFocus
          required
        />
      </div>
      {errorLine}
      <Button type="submit" loading={loading}>
        Continuar
      </Button>
      {cancelButton}
    </form>
  );
}
