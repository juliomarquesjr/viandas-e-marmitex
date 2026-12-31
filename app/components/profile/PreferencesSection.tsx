import { ADMIN_THEME_ACCENTS, useAdminTheme } from "@/app/admin/components/layout/AdminThemeProvider";
import { HOME_PAGES } from "@/lib/profile/rules";
import { cn } from "@/lib/utils";
import { Calculator, Check, Gauge, Moon, ShoppingCart, Sun, Truck, type LucideIcon } from "lucide-react";

const HOME_OPTIONS: Record<string, { label: string; icon: LucideIcon }> = {
  "/admin": { label: "Dashboard", icon: Gauge },
  "/admin/pdv": { label: "PDV", icon: Calculator },
  "/admin/pre-orders": { label: "Pré-Pedidos", icon: ShoppingCart },
  "/delivery/dashboard": { label: "Entregas", icon: Truck },
};
const MODES = [
  { id: "light", label: "Claro", icon: Sun },
  { id: "dark", label: "Escuro", icon: Moon },
] as const;

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";

interface PreferencesSectionProps {
  role: string;
  homePage: string;
  onHomePageChange: (page: string) => void;
}

export function PreferencesSection({ role, homePage, onHomePageChange }: PreferencesSectionProps) {
  const isAdmin = role === "admin";
  return (
    <div className="flex flex-col gap-5">
      <fieldset>
        <legend className="mb-2.5 text-sm font-medium text-[color:var(--foreground)]">Página que abre ao entrar</legend>
        <div className="grid auto-cols-fr grid-flow-col gap-2.5">
          {HOME_PAGES[isAdmin ? "admin" : "pdv"].map((page) => {
            const { label, icon: Icon } = HOME_OPTIONS[page];
            const selected = page === homePage;
            return (
              <button
                key={page}
                type="button"
                aria-pressed={selected}
                onClick={() => onHomePageChange(page)}
                className={cn(
                  "flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-xl border-2 px-1 py-2 text-[13px] font-medium transition-colors",
                  FOCUS,
                  selected
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-[color:var(--border)] text-[color:var(--foreground)] hover:bg-[color:var(--muted)]"
                )}
              >
                <Icon className="h-[18px] w-[18px]" aria-hidden />
                {label}
              </button>
            );
          })}
        </div>
      </fieldset>
      {isAdmin ? <ThemeFields /> : null}
    </div>
  );
}

/** O tema muda e é salvo no clique: a pessoa precisa ver a cor para escolher. */
function ThemeFields() {
  const { preferences, setMode, setAccent } = useAdminTheme();
  return (
    <fieldset>
      <legend className="mb-2.5 text-sm font-medium text-[color:var(--foreground)]">Tema e cor</legend>
      <div className="flex gap-1 rounded-xl bg-[color:var(--muted)] p-1">
        {MODES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={preferences.mode === id}
            onClick={() => setMode(id)}
            className={cn(
              "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg text-sm transition-colors",
              FOCUS,
              preferences.mode === id
                ? "bg-[color:var(--card)] font-semibold text-[color:var(--foreground)] shadow-sm"
                : "font-medium text-[color:var(--muted-foreground-strong)] hover:text-[color:var(--foreground)]"
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>
      <div className="-ml-1.5 mt-2.5 flex gap-1">
        {ADMIN_THEME_ACCENTS.map((accent) => (
          <button
            key={accent.id}
            type="button"
            aria-label={accent.label}
            aria-pressed={preferences.accent === accent.id}
            title={accent.label}
            onClick={() => setAccent(accent.id)}
            className={cn("flex h-11 w-11 items-center justify-center rounded-full", FOCUS)}
          >
            <span
              className="flex h-8 w-8 items-center justify-center rounded-full text-white"
              style={{
                background: accent.primary,
                boxShadow: preferences.accent === accent.id ? `0 0 0 2px var(--card), 0 0 0 4px ${accent.primary}` : undefined,
              }}
            >
              {preferences.accent === accent.id ? <Check className="h-4 w-4" aria-hidden /> : null}
            </span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-[color:var(--muted-foreground)]">Muda na hora e vale em qualquer aparelho em que você entrar.</p>
    </fieldset>
  );
}
