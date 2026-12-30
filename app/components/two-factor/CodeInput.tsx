"use client";

import { Input } from "@/app/components/ui/input";
import { useId } from "react";

interface CodeInputProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  /** Aceita também códigos de recuperação (letras e números). */
  recovery?: boolean;
  autoFocus?: boolean;
}

/** Campo do código de 6 dígitos ou, com `recovery`, de um código de recuperação. */
export function CodeInput({ value, onChange, label, recovery = false, autoFocus }: CodeInputProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-[color:var(--foreground)]">
        {label ?? (recovery ? "Código de recuperação" : "Código do aplicativo")}
      </label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(recovery ? event.target.value : event.target.value.replace(/\D/g, "").slice(0, 6))}
        inputMode={recovery ? "text" : "numeric"}
        autoComplete="one-time-code"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder={recovery ? "XXXX-XXXX-XXXX-XXXX" : "000000"}
        inputSize="lg"
        className="border-[color:var(--border-dark)] bg-[color:var(--card)] font-mono tracking-widest text-[color:var(--foreground)]"
        autoFocus={autoFocus}
        required
      />
    </div>
  );
}
