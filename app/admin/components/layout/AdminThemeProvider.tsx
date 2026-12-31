"use client";

import * as React from "react";
import { THEME_ACCENTS, THEME_MODES, type Theme, type ThemeAccent, type ThemeMode } from "@/lib/profile/rules";
import { useAccountProfile } from "../account/AccountProfileProvider";

export type AdminThemeMode = ThemeMode;
export type AdminThemeAccent = ThemeAccent;
export type AdminThemePreferences = Theme;

interface AdminThemeAccentOption {
  id: AdminThemeAccent;
  label: string;
  primary: string;
  hover: string;
  rgb: string;
}

interface AdminThemeContextValue {
  preferences: AdminThemePreferences;
  resolvedTheme: AdminThemePreferences & { accentOption: AdminThemeAccentOption };
  setMode: (mode: AdminThemeMode) => void;
  setAccent: (accent: AdminThemeAccent) => void;
  resetPreferences: () => void;
}

const STORAGE_KEY = "admin-theme-preferences";

const DEFAULT_PREFERENCES: AdminThemePreferences = {
  mode: "light",
  accent: "blue",
};

export const ADMIN_THEME_ACCENTS: AdminThemeAccentOption[] = [
  { id: "blue", label: "Azul", primary: "#2563eb", hover: "#1d4ed8", rgb: "37 99 235" },
  { id: "emerald", label: "Verde", primary: "#059669", hover: "#047857", rgb: "5 150 105" },
  { id: "amber", label: "Âmbar", primary: "#d97706", hover: "#b45309", rgb: "217 119 6" },
  { id: "rose", label: "Rosa", primary: "#e11d48", hover: "#be123c", rgb: "225 29 72" },
  { id: "violet", label: "Violeta", primary: "#7c3aed", hover: "#6d28d9", rgb: "124 58 237" },
];

const AdminThemeContext = React.createContext<AdminThemeContextValue | undefined>(undefined);

function isThemeMode(value: unknown): value is AdminThemeMode {
  return THEME_MODES.some((mode) => mode === value);
}

function isThemeAccent(value: unknown): value is AdminThemeAccent {
  return THEME_ACCENTS.some((accent) => accent === value);
}

function readStoredPreferences(): AdminThemePreferences {
  if (typeof window === "undefined") {
    return DEFAULT_PREFERENCES;
  }

  try {
    const rawValue = window.localStorage.getItem(STORAGE_KEY);

    if (!rawValue) {
      return DEFAULT_PREFERENCES;
    }

    const parsed = JSON.parse(rawValue) as Partial<AdminThemePreferences>;

    return {
      mode: isThemeMode(parsed.mode) ? parsed.mode : DEFAULT_PREFERENCES.mode,
      accent: isThemeAccent(parsed.accent) ? parsed.accent : DEFAULT_PREFERENCES.accent,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function getAccentOption(accent: AdminThemeAccent): AdminThemeAccentOption {
  return ADMIN_THEME_ACCENTS.find((option) => option.id === accent) ?? ADMIN_THEME_ACCENTS[0];
}

function applyPreferencesToRoot(
  preferences: AdminThemePreferences,
  accentOption: AdminThemeAccentOption,
) {
  const root = document.documentElement;

  root.setAttribute("data-admin-theme-scope", "");
  root.setAttribute("data-admin-theme", preferences.mode);
  root.setAttribute("data-admin-accent", preferences.accent);
  root.style.setProperty("--admin-accent-primary", accentOption.primary);
  root.style.setProperty("--admin-accent-hover", accentOption.hover);
  root.style.setProperty("--admin-accent-rgb", accentOption.rgb);
}

function removePreferencesFromRoot() {
  const root = document.documentElement;

  root.removeAttribute("data-admin-theme-scope");
  root.removeAttribute("data-admin-theme");
  root.removeAttribute("data-admin-accent");
  root.style.removeProperty("--admin-accent-primary");
  root.style.removeProperty("--admin-accent-hover");
  root.style.removeProperty("--admin-accent-rgb");
}

export function AdminThemeProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = React.useState<AdminThemePreferences>(DEFAULT_PREFERENCES);
  const hasHydratedPreferencesRef = React.useRef(false);
  const shouldSkipNextPersistenceRef = React.useRef(true);

  React.useLayoutEffect(() => {
    const storedPreferences = readStoredPreferences();
    const storedAccentOption = getAccentOption(storedPreferences.accent);

    applyPreferencesToRoot(storedPreferences, storedAccentOption);
    setPreferences(storedPreferences);
    hasHydratedPreferencesRef.current = true;

    return () => {
      removePreferencesFromRoot();
      hasHydratedPreferencesRef.current = false;
    };
  }, []);

  React.useEffect(() => {
    if (!hasHydratedPreferencesRef.current) {
      return;
    }

    if (shouldSkipNextPersistenceRef.current) {
      shouldSkipNextPersistenceRef.current = false;
      return;
    }

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignora indisponibilidade do localStorage sem quebrar a UI.
    }
  }, [preferences]);

  // O tema é da conta: vale em qualquer aparelho. O navegador só guarda uma cópia, para a tela já abrir certa.
  const { profile, save } = useAccountProfile();
  const loadedRef = React.useRef(false);
  React.useEffect(() => {
    // só na primeira leitura: depois disso, o que está na tela é sempre mais novo que a resposta do servidor
    if (!profile?.available || loadedRef.current) return;
    loadedRef.current = true;
    setPreferences(profile.theme ?? DEFAULT_PREFERENCES);
  }, [profile]);

  const change = React.useCallback(
    (theme: AdminThemePreferences) => {
      loadedRef.current = true;
      setPreferences(theme);
      // sem conexão ou sem a tabela, o tema continua valendo neste navegador
      save({ theme }).catch(() => undefined);
    },
    [save],
  );
  const setMode = React.useCallback((mode: AdminThemeMode) => change({ ...preferences, mode }), [change, preferences]);
  const setAccent = React.useCallback((accent: AdminThemeAccent) => change({ ...preferences, accent }), [change, preferences]);
  const resetPreferences = React.useCallback(() => change(DEFAULT_PREFERENCES), [change]);

  const accentOption = React.useMemo(
    () =>
      getAccentOption(preferences.accent),
    [preferences.accent],
  );

  React.useLayoutEffect(() => {
    applyPreferencesToRoot(preferences, accentOption);

    return () => {
      removePreferencesFromRoot();
    };
  }, [accentOption.hover, accentOption.primary, accentOption.rgb, preferences.accent, preferences.mode]);

  const value = React.useMemo<AdminThemeContextValue>(
    () => ({
      preferences,
      resolvedTheme: {
        ...preferences,
        accentOption,
      },
      setMode,
      setAccent,
      resetPreferences,
    }),
    [accentOption, preferences, resetPreferences, setAccent, setMode],
  );

  return (
    <AdminThemeContext.Provider value={value}>
      <div
        data-admin-theme-scope=""
        data-admin-theme={preferences.mode}
        data-admin-accent={preferences.accent}
        className="min-h-dvh bg-background text-foreground transition-colors duration-200"
        style={
          {
            "--admin-accent-primary": accentOption.primary,
            "--admin-accent-hover": accentOption.hover,
            "--admin-accent-rgb": accentOption.rgb,
          } as React.CSSProperties
        }
      >
        {children}
      </div>
    </AdminThemeContext.Provider>
  );
}

export function useAdminTheme() {
  const context = React.useContext(AdminThemeContext);

  if (!context) {
    throw new Error("useAdminTheme must be used within an AdminThemeProvider");
  }

  return context;
}
