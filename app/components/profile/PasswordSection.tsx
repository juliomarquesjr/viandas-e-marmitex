"use client";

import { useToast } from "@/app/components/Toast";
import { errorMessage } from "@/app/components/two-factor/api";
import { SecurityRow } from "@/app/components/two-factor/SecurityRow";
import { Button } from "@/app/components/ui/button";
import { LockKeyhole } from "lucide-react";
import { useSession } from "next-auth/react";
import { useState, type FormEvent } from "react";
import { saveProfile } from "./api";
import { Field } from "./Field";

export function PasswordSection({ onChanged }: { onChanged: () => void }) {
  const { data: session } = useSession();
  const { showToast } = useToast();
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setEditing(false);
    setPassword("");
    setRepeated("");
    setError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const user = session?.user;
    if (!user) return;
    if (password !== repeated) return setError("As senhas não são iguais.");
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
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="profile-password" label="Nova senha" type="password" value={password} onChange={setPassword} autoComplete="new-password" minLength={6} required />
            <Field id="profile-password-repeat" label="Repita a nova senha" type="password" value={repeated} onChange={setRepeated} autoComplete="new-password" minLength={6} required />
          </div>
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
