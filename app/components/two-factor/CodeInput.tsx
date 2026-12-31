"use client";

import { Input } from "@/app/components/ui/input";
import { useEffect, useId, useRef, useState } from "react";

const DIGITS = 6;

interface CodeInputProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  /** Campo de texto para um código de recuperação, no lugar dos quadrados. */
  recovery?: boolean;
  /** Envia o formulário ao completar o sexto dígito. */
  submitOnComplete?: boolean;
  autoFocus?: boolean;
  /** O último código foi recusado: quadrados em vermelho até a pessoa digitar de novo. */
  invalid?: boolean;
}

/** Campo do código de 6 dígitos, em quadrados (000-000), ou, com `recovery`, de um código de recuperação. */
export function CodeInput({ value, onChange, label, recovery = false, submitOnComplete, autoFocus, invalid }: CodeInputProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-[color:var(--foreground)]">
        {label ?? (recovery ? "Código de recuperação" : "Código do aplicativo")}
      </label>
      {recovery ? (
        <Input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          inputSize="lg"
          className="border-[color:var(--border-dark)] bg-[color:var(--card)] font-mono tracking-widest text-[color:var(--foreground)]"
          autoFocus={autoFocus}
          required
        />
      ) : (
        <DigitBoxes id={id} value={value} onChange={onChange} submitOnComplete={submitOnComplete} autoFocus={autoFocus} invalid={invalid && !value} />
      )}
    </div>
  );
}

type DigitBoxesProps = Pick<CodeInputProps, "value" | "onChange" | "submitOnComplete" | "autoFocus" | "invalid"> & { id: string };

/**
 * Um único campo transparente sobre seis quadrados desenhados: colar, apagar, o preenchimento automático do
 * celular e o leitor de tela funcionam como em qualquer campo.
 */
function DigitBoxes({ id, value, onChange, submitOnComplete, autoFocus, invalid }: DigitBoxesProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, DIGITS - 1);

  // Depois da renderização, para o formulário já enxergar o código completo
  useEffect(() => {
    if (submitOnComplete && value.length === DIGITS) inputRef.current?.form?.requestSubmit();
  }, [submitOnComplete, value]);

  // O cursor fica sempre no fim, onde está o quadrado destacado. Selecionar tudo continua funcionando.
  // Lê do próprio campo: ao digitar rápido, `value` ainda pode ser o da renderização anterior
  const caretToEnd = () => {
    const input = inputRef.current;
    if (!input || input.selectionStart !== input.selectionEnd || input.selectionStart === input.value.length) return;
    input.setSelectionRange(input.value.length, input.value.length);
  };

  return (
    <div className="relative">
      <div aria-hidden className="flex items-center gap-1.5 sm:gap-2">
        {Array.from({ length: DIGITS }, (_, index) => (
          <div key={index} className="contents">
            {index === DIGITS / 2 ? (
              <span className="shrink-0 text-lg font-semibold text-[color:var(--muted-foreground)]">-</span>
            ) : null}
            <span
              className={`flex h-12 min-w-0 sm:h-14 flex-1 items-center justify-center rounded-lg border bg-[color:var(--card)] font-mono text-xl font-semibold text-[color:var(--foreground)] transition-shadow ${
                focused && index === active
                  ? "border-primary ring-2 ring-primary/30"
                  : invalid
                    ? "border-red-500"
                    : "border-[color:var(--border-dark)]"
              }`}
            >
              {value[index] ??
                (focused && index === active ? <span className="h-5 w-px animate-pulse bg-[color:var(--foreground)]" /> : null)}
            </span>
          </div>
        ))}
      </div>
      <input
        ref={inputRef}
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, DIGITS))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSelect={caretToEnd}
        inputMode="numeric"
        pattern={`[0-9]{${DIGITS}}`}
        title="Digite os 6 números do aplicativo"
        autoComplete="one-time-code"
        autoFocus={autoFocus}
        required
        aria-invalid={invalid || undefined}
        className="absolute inset-0 h-full w-full cursor-text text-base opacity-0"
      />
    </div>
  );
}

/** Código do aplicativo, com a opção de usar um código de recuperação. */
export function CodeOrRecoveryInput({ label, onChange, ...props }: Omit<CodeInputProps, "recovery" | "submitOnComplete">) {
  const [recovery, setRecovery] = useState(false);
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="w-full">
        <CodeInput key={String(recovery)} {...props} onChange={onChange} label={recovery ? undefined : label} recovery={recovery} />
      </div>
      <button
        type="button"
        className="text-sm text-primary underline-offset-4 hover:underline"
        onClick={() => {
          setRecovery((current) => !current);
          onChange("");
        }}
      >
        {recovery ? "Usar o aplicativo" : "Usar código de recuperação"}
      </button>
    </div>
  );
}
