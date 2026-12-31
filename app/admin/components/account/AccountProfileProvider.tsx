"use client";

import { DEFAULT_ALERTS, type ProfileChanges, type ProfileDTO } from "@/lib/profile/rules";
import { useSession } from "next-auth/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

interface AccountProfileValue {
  /** null enquanto carrega (ou se a leitura falhou). */
  profile: ProfileDTO | null;
  reload: () => Promise<void>;
  /** Grava na conta e atualiza todas as telas que leem daqui. Lança o motivo se não der. */
  save: (changes: ProfileChanges) => Promise<void>;
}

const AccountProfileContext = createContext<AccountProfileValue>({ profile: null, reload: async () => {}, save: async () => {} });

export const useAccountProfile = () => useContext(AccountProfileContext);

/** Avisos escolhidos pela pessoa; enquanto não carregam, valem os padrões. */
export const useAlertPreferences = () => useAccountProfile().profile?.alerts ?? DEFAULT_ALERTS;

async function request(init?: RequestInit): Promise<ProfileDTO> {
  const response = await fetch("/api/profile", { cache: "no-store", ...init });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Não foi possível salvar. Tente de novo.");
  return result;
}

/** Dados e preferências da conta, lidos uma vez e compartilhados pelo perfil, pelo tema e pelos avisos. */
export function AccountProfileProvider({ children }: { children: ReactNode }) {
  const userId = useSession().data?.user?.id;
  const [profile, setProfile] = useState<ProfileDTO | null>(null);

  const reload = useCallback(async () => setProfile(await request()), []);

  useEffect(() => {
    if (userId) reload().catch(() => undefined);
  }, [userId, reload]);

  const save = useCallback(async (changes: ProfileChanges) => {
    setProfile(await request({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes) }));
  }, []);

  const value = useMemo(() => ({ profile, reload, save }), [profile, reload, save]);
  return <AccountProfileContext.Provider value={value}>{children}</AccountProfileContext.Provider>;
}
