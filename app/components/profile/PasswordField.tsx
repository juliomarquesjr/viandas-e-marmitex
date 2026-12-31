"use client";

import { Input } from "@/app/components/ui/input";
import { Eye, EyeOff } from "lucide-react";
import { useState, type ReactNode } from "react";

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  minLength: number;
  autoFocus?: boolean;
  invalid?: boolean;
  /** Orientação abaixo do campo, lida junto com ele. */
  children?: ReactNode;
}

/** Campo de senha nova com o botão de mostrar o que foi digitado. */
export function PasswordField({ id, label, value, onChange, minLength, autoFocus, invalid, children }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-[color:var(--foreground)]">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="new-password"
          autoCapitalize="none"
          spellCheck={false}
          minLength={minLength}
          autoFocus={autoFocus}
          required
          aria-invalid={invalid || undefined}
          aria-describedby={`${id}-hint`}
          className={`h-11 bg-[color:var(--card)] pr-12 text-[color:var(--foreground)] ${
            invalid ? "border-red-500 hover:border-red-500" : "border-[color:var(--border-dark)]"
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          aria-controls={id}
          className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-lg text-[color:var(--muted-foreground)] transition-colors hover:text-[color:var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </button>
      </div>
      <div id={`${id}-hint`} aria-live="polite" className="min-h-4 text-xs text-[color:var(--muted-foreground)]">
        {children}
      </div>
    </div>
  );
}
