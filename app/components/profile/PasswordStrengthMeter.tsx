import type { PasswordStrength, StrengthLevel } from "@/lib/profile/password-strength";

const BAR: Record<StrengthLevel, string> = { 1: "bg-red-500", 2: "bg-amber-500", 3: "bg-lime-500", 4: "bg-emerald-500" };

/** Quatro barras e a palavra: a cor sozinha não informa. */
export function PasswordStrengthMeter({ level, label, tip }: PasswordStrength) {
  return (
    <div className="flex flex-col gap-1.5 pt-0.5">
      <div aria-hidden className="grid grid-cols-4 gap-1.5">
        {([1, 2, 3, 4] as const).map((step) => (
          <span
            key={step}
            className={`h-1.5 rounded-full transition-colors duration-200 ${step <= level ? BAR[level] : "bg-[color:var(--border)]"}`}
          />
        ))}
      </div>
      <p>
        <span className="font-medium text-[color:var(--foreground)]">Senha {label.toLowerCase()}.</span> {tip}
      </p>
    </div>
  );
}
