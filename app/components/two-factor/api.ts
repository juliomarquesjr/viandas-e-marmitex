export interface TwoFactorDevice {
  id: string;
  label: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

export interface TwoFactorStatus {
  available: boolean;
  enabled: boolean;
  requiredFrom: string | null;
  trustedDays: number;
  recoveryCodesLeft: number;
  devices: TwoFactorDevice[];
}

/** Avisa as telas abertas (faixa de aviso, menu) que a situação mudou. */
export const TWO_FACTOR_CHANGED_EVENT = "two-factor-changed";

export async function twoFactorRequest<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`/api/two-factor${path}`, {
    method,
    cache: "no-store",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir. Tente de novo.");
  return data as T;
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Não foi possível concluir. Tente de novo.";

export const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
