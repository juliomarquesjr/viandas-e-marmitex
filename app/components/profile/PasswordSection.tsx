"use client";

import { useToast } from "@/app/components/Toast";
import { errorMessage } from "@/app/components/two-factor/api";
import { SecurityRow } from "@/app/components/two-factor/SecurityRow";
import { Button } from "@/app/components/ui/button";
import { MIN_PASSWORD_LENGTH, passwordStrength } from "@/lib/profile/password-strength";
import { Check, LockKeyhole, X } from "lucide-react";
import { useSession } from "next-auth/react";
import { useState, type FormEvent } from "react";
import { saveProfile } from "./api";
import { PasswordField } from "./PasswordField";
import { PasswordStrengthMeter } from "./PasswordStrengthMeter";

export function PasswordSection({ onChanged }: { onChanged: () => void }) {
  const { data: session } = useSession();
  const { showToast } = useToast();
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = passwordStrength(password, [session?.user?.name ?? "", session?.user?.email ?? ""]);
  const matches = password !== "" && password === repeated;
  // Enquanto a repetição ainda é o começo da senha, a pessoa só não terminou de digitar
  const differs = repeated !== "" && !password.startsWith(repeated);

  const close = () => {
    setEditing(false);
    setPassword("");
    setRepeated("");
    setError(null);
  };

  const edit = (set: (value: string) => void) => (value: string) => {
    set(value);
    setError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const user = session?.user;
    if (!user) return;
    if (password !== repeated) return setError("As senhas não coincidem.");
    setSaving(true);
    setError(null);
    try {
      await saveProfile({ id: user.id, name: user.name ?? "", email: user.email ?? "", password });
      close();
      showToast("Senha alterada.", "success");
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-[color:var(--border)]">
      <SecurityRow
        icon={LockKeyhole}
        title="Senha"
        text="Trocar a senha esquece os dispositivos lembrados"
        action={
          editing ? null : (
            <Button type="button" size="sm" variant="outline" aria-label="Alterar senha" onClick={() => setEditing(true)}>
              Alterar
            </Button>
          )
        }
      />
      {editing ? (
        <form onSubmit={submit} className="flex flex-col gap-4 border-t border-[color:var(--border)] p-4">
          <PasswordField id="profile-password" label="Nova senha" value={password} onChange={edit(setPassword)} minLength={MIN_PASSWORD_LENGTH} autoFocus>
            {password ? <PasswordStrengthMeter {...strength} /> : `Pelo menos ${MIN_PASSWORD_LENGTH} caracteres. Quanto mais longa, mais segura.`}
          </PasswordField>
          <PasswordField id="profile-password-repeat" label="Repita a nova senha" value={repeated} onChange={edit(setRepeated)} minLength={MIN_PASSWORD_LENGTH} invalid={differs}>
            {matches ? (
              <span className="flex items-center gap-1.5 font-medium text-emerald-700 [[data-admin-theme=dark]_&]:text-emerald-400">
                <Check className="h-4 w-4" aria-hidden /> As senhas coincidem
              </span>
            ) : differs ? (
              <span className="flex items-center gap-1.5 font-medium text-red-600 [[data-admin-theme=dark]_&]:text-red-400">
                <X className="h-4 w-4" aria-hidden /> As senhas não coincidem
              </span>
            ) : null}
          </PasswordField>
          {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={saving}>
              Salvar senha
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={close}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
