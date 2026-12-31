export interface ProfileData {
  id: string;
  name: string;
  email: string;
  imageUrl?: string;
  password?: string;
}

/** Atualiza o próprio usuário. Cargo e situação não vão no pedido, então não mudam por aqui. */
export async function saveProfile(data: ProfileData): Promise<void> {
  const response = await fetch("/api/users", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (response.ok) return;
  const result = await response.json().catch(() => ({}));
  throw new Error(
    result.error === "User with this email already exists"
      ? "Este e-mail já é usado por outro usuário."
      : "Não foi possível salvar. Tente de novo."
  );
}
