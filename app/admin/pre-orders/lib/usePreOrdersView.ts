"use client";

import { useAccountProfile } from "@/app/admin/components/account/AccountProfileProvider";
import { isPreOrdersView, type PreOrdersView } from "@/lib/profile/rules";
import { useCallback, useEffect, useRef, useState } from "react";

const STORAGE_KEY = "admin-pre-orders-view";
const DEFAULT_VIEW: PreOrdersView = "table";

function remember(view: PreOrdersView) {
  try {
    window.localStorage.setItem(STORAGE_KEY, view);
  } catch {
    // storage indisponível: vale o que está na conta
  }
}

/**
 * Tabela ou quadro. A escolha é da conta e vale em qualquer aparelho, como o tema; o navegador só guarda uma
 * cópia, para a tela já abrir certa antes de a conta responder.
 */
export function usePreOrdersView(onSaveError: () => void) {
  const { profile, save } = useAccountProfile();
  const [view, setView] = useState<PreOrdersView>(DEFAULT_VIEW);
  const settledRef = useRef(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!settledRef.current && isPreOrdersView(saved)) setView(saved);
    } catch {
      // storage indisponível: segue o padrão até a conta responder
    }
  }, []);

  useEffect(() => {
    // só na primeira leitura: depois disso, o que está na tela é mais novo que a resposta do servidor
    if (!profile?.available || settledRef.current) return;
    settledRef.current = true;
    const chosen = profile.preOrdersView ?? DEFAULT_VIEW;
    setView(chosen);
    remember(chosen);
  }, [profile]);

  const changeView = useCallback(
    (next: PreOrdersView) => {
      settledRef.current = true;
      setView(next);
      remember(next);
      save({ preOrdersView: next }).catch(onSaveError);
    },
    [save, onSaveError],
  );

  return { view, changeView };
}
