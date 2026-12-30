"use client";

import { UserPhotoModal } from "@/app/admin/users/components/UserPhotoModal";
import { useToast } from "@/app/components/Toast";
import { errorMessage } from "@/app/components/two-factor/api";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Camera, User } from "lucide-react";
import type { Session } from "next-auth";
import { useSession } from "next-auth/react";
import { useEffect, useState, type FormEvent } from "react";
import { saveProfile } from "./api";

/** Só monta o formulário com a sessão carregada: os campos partem dos dados dela. */
export function ProfileDataTab() {
  const { data: session } = useSession();
  return session?.user ? <ProfileDataForm user={session.user} /> : null;
}

function ProfileDataForm({ user }: { user: Session["user"] }) {
  const { update } = useSession();
  const { showToast } = useToast();
  const [name, setName] = useState(user.name ?? "");
  const [email, setEmail] = useState(user.email ?? "");
  const [imageUrl, setImageUrl] = useState(user.image ?? "");
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.preview);
  }, [photo]);

  const currentPhoto = photo?.preview ?? imageUrl;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      let nextImage = imageUrl;
      if (photo) {
        const body = new FormData();
        body.append("file", photo.file);
        body.append("prefix", "user");
        if (user.image) body.append("oldImageUrl", user.image);
        const response = await fetch("/api/upload", { method: "POST", body });
        if (!response.ok) throw new Error("Não foi possível enviar a foto.");
        nextImage = (await response.json()).url;
      }
      await saveProfile({ id: user.id, name: name.trim(), email: email.trim(), imageUrl: nextImage });
      setImageUrl(nextImage);
      setPhoto(null);
      // A sessão relê os dados do banco
      await update({});
      showToast("Perfil atualizado com sucesso!", "success");
    } catch (error) {
      showToast(errorMessage(error), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[color:var(--muted)] text-[color:var(--muted-foreground)]">
            {currentPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={currentPhoto} alt="Sua foto" className="h-full w-full object-cover" />
            ) : (
              <User className="h-7 w-7" />
            )}
          </div>
          {/* O envio de fotos é liberado só para administradores */}
          {user.role === "admin" ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setPhotoOpen(true)} leftIcon={<Camera className="h-4 w-4" />}>
              {currentPhoto ? "Alterar foto" : "Adicionar foto"}
            </Button>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="profile-name" label="Nome" value={name} onChange={setName} autoComplete="name" />
          <Field id="profile-email" label="E-mail" type="email" value={email} onChange={setEmail} autoComplete="email" />
        </div>
        <Button type="submit" loading={saving} className="self-start">
          Salvar
        </Button>
      </form>
      <UserPhotoModal
        isOpen={photoOpen}
        onClose={() => setPhotoOpen(false)}
        currentPhotoUrl={currentPhoto || undefined}
        onPhotoSelected={(file) => {
          setPhoto({ file, preview: URL.createObjectURL(file) });
          setPhotoOpen(false);
        }}
        onRemovePhoto={() => {
          setPhoto(null);
          setImageUrl("");
          setPhotoOpen(false);
        }}
      />
    </>
  );
}

interface FieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  minLength?: number;
}

export function Field({ id, label, value, onChange, ...input }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-[color:var(--foreground)]">
        {label}
      </label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="border-[color:var(--border-dark)] bg-[color:var(--card)] text-[color:var(--foreground)]"
        required
        {...input}
      />
    </div>
  );
}
