import { Input } from "@/app/components/ui/input";
import type { InputHTMLAttributes } from "react";

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "size"> {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Para que o sistema usa o campo. */
  hint?: string;
}

export function Field({ id, label, hint, onChange, ...input }: FieldProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-[color:var(--foreground)]">
        {label}
      </label>
      <Input
        id={id}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 border-[color:var(--border-dark)] bg-[color:var(--card)] text-[color:var(--foreground)]"
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...input}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-[color:var(--muted-foreground)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
