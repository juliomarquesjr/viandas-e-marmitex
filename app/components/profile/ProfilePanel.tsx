"use client";

import { useAccountProfile } from "@/app/admin/components/account/AccountProfileProvider";
import { UserPhotoModal } from "@/app/admin/users/components/UserPhotoModal";
import { useToast } from "@/app/components/Toast";
import { errorMessage } from "@/app/components/two-factor/api";
import { Button } from "@/app/components/ui/button";
import { phoneMask, type ProfileDTO } from "@/lib/profile/rules";
import { Bell, ShieldCheck, SlidersHorizontal, User } from "lucide-react";
import type { Session } from "next-auth";
import { useSession } from "next-auth/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertsSection } from "./AlertsSection";
import { saveProfile } from "./api";
import { Field } from "./Field";
import { PreferencesSection } from "./PreferencesSection";
import { ProfileBadge } from "./ProfileBadge";
import { ProfileSection } from "./ProfileSection";
import { SecuritySection } from "./SecuritySection";

export type ProfileSectionId = "data" | "security" | "alerts" | "preferences";

interface ProfilePanelProps {
  initialSection: ProfileSectionId;
  onClose: () => void;
}

/** Só monta o formulário com a sessão e o perfil carregados: os campos partem deles. */
export function ProfilePanel(props: ProfilePanelProps) {
  const { data: session } = useSession();
  const { profile, reload } = useAccountProfile();
  const [failed, setFailed] = useState(false);
  const missing = !profile;

  // A leitura feita ao abrir o sistema pode ter falhado: tenta de novo ao abrir o painel
  useEffect(() => {
    if (missing) reload().catch(() => setFailed(true));
  }, [missing, reload]);

  if (!session?.user || !profile) {
    return (
      <p className="px-4 py-4 text-sm text-[color:var(--muted-foreground)] sm:px-6">
        {failed ? "Não foi possível abrir o perfil. Feche e tente de novo." : "Carregando…"}
      </p>
    );
  }
  return <ProfileForm user={session.user} profile={profile} {...props} />;
}

const startDraft = (user: Session["user"], profile: ProfileDTO) => ({
  name: user.name ?? "",
  email: user.email ?? "",
  imageUrl: user.image ?? "",
  displayName: profile.displayName,
  phone: phoneMask(profile.phone),
  jobTitle: profile.jobTitle,
  homePage: profile.homePage,
  alerts: profile.alerts,
});

function ProfileForm({ user, profile, initialSection, onClose }: ProfilePanelProps & { user: Session["user"]; profile: ProfileDTO }) {
  const { update } = useSession();
  const { save } = useAccountProfile();
  const { showToast } = useToast();
  const [saved, setSaved] = useState(() => startDraft(user, profile));
  const [draft, setDraft] = useState(saved);
  const [section, setSection] = useState<ProfileSectionId | null>(initialSection);
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.preview);
  }, [photo]);

  const set = <K extends keyof typeof draft>(key: K) => (value: (typeof draft)[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const toggle = (id: ProfileSectionId) => () => setSection((current) => (current === id ? null : id));

  const { name, email, imageUrl, ...account } = draft;
  const dirty = !!photo || JSON.stringify(draft) !== JSON.stringify(saved);
  const currentPhoto = photo?.preview ?? imageUrl;

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (formRef.current && !formRef.current.checkValidity()) {
      // o navegador só aponta o campo com problema se ele estiver visível
      setSection("data");
      requestAnimationFrame(() => formRef.current?.reportValidity());
      return;
    }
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
      if (profile.available) await save(account);
      await saveProfile({ id: user.id, name: name.trim(), email: email.trim(), imageUrl: nextImage });
      const next = { ...draft, name: name.trim(), email: email.trim(), imageUrl: nextImage };
      setDraft(next);
      setSaved(next);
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

  const isAdmin = user.role === "admin";
  return (
    <>
      <div className="scroll-slim flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-5 pt-1 sm:px-6">
        <ProfileBadge
          name={draft.displayName.trim() || name}
          jobTitle={draft.jobTitle.trim()}
          roleLabel={isAdmin ? "Administrador" : "PDV"}
          photo={currentPhoto || undefined}
          memberSince={profile.memberSince}
          lastLoginAt={profile.lastLoginAt}
          // O envio de fotos é liberado só para administradores
          onChangePhoto={isAdmin ? () => setPhotoOpen(true) : undefined}
        />

        <ProfileSection
          id="data"
          icon={User}
          title="Meus dados"
          summary={profile.available ? "Nome, e-mail, celular e função" : "Nome e e-mail"}
          open={section === "data"}
          onToggle={toggle("data")}
        >
          <form ref={formRef} onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
            <Field id="profile-name" label="Nome completo" value={name} onChange={set("name")} autoComplete="name" required />
            {profile.available ? (
              <Field
                id="profile-display-name"
                label="Como quer ser chamado"
                hint="No rastreio da entrega e nas conversas"
                value={draft.displayName}
                onChange={set("displayName")}
                autoComplete="nickname"
                maxLength={40}
              />
            ) : null}
            <Field id="profile-email" label="E-mail" hint="Usado para entrar no sistema" type="email" value={email} onChange={set("email")} autoComplete="email" required />
            {profile.available ? (
              <>
                <Field
                  id="profile-phone"
                  label="Celular com WhatsApp"
                  hint="Para receber avisos do sistema"
                  type="tel"
                  value={draft.phone}
                  onChange={(value) => set("phone")(phoneMask(value))}
                  autoComplete="tel-national"
                  placeholder="(00) 00000-0000"
                  pattern="\(\d{2}\) \d{4,5}-\d{4}"
                  title="Informe o celular com DDD"
                />
                <Field
                  id="profile-job-title"
                  label="Função na equipe"
                  hint="Aparece na lista de usuários"
                  value={draft.jobTitle}
                  onChange={set("jobTitle")}
                  autoComplete="organization-title"
                  maxLength={40}
                />
              </>
            ) : null}
            {/* Enter em qualquer campo salva; o botão visível fica no rodapé do painel */}
            <button type="submit" hidden />
          </form>
        </ProfileSection>

        <ProfileSection
          id="security"
          icon={ShieldCheck}
          title="Segurança"
          summary="Senha, verificação em duas etapas e dispositivos"
          open={section === "security"}
          onToggle={toggle("security")}
        >
          <SecuritySection />
        </ProfileSection>

        {profile.available ? (
          <>
            <ProfileSection
              id="alerts"
              icon={Bell}
              title="Avisos"
              summary="O que chega até você e por onde"
              open={section === "alerts"}
              onToggle={toggle("alerts")}
            >
              <AlertsSection role={user.role} alerts={draft.alerts} onChange={set("alerts")} phone={draft.phone} channels={profile.channels} />
            </ProfileSection>
            <ProfileSection
              id="preferences"
              icon={SlidersHorizontal}
              title="Preferências"
              summary={isAdmin ? "Página inicial, tema e cor" : "Página inicial"}
              open={section === "preferences"}
              onToggle={toggle("preferences")}
            >
              <PreferencesSection role={user.role} homePage={draft.homePage} onHomePageChange={set("homePage")} />
            </ProfileSection>
          </>
        ) : null}
      </div>

      <div className="flex shrink-0 justify-end gap-2.5 border-t border-[color:var(--border)] bg-[color:var(--card)] px-4 py-3 sm:px-6">
        <Button type="button" variant="outline" size="lg" onClick={onClose}>
          {dirty ? "Cancelar" : "Fechar"}
        </Button>
        <Button type="button" size="lg" onClick={() => void submit()} loading={saving} disabled={!dirty}>
          Salvar
        </Button>
      </div>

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
          set("imageUrl")("");
          setPhotoOpen(false);
        }}
      />
    </>
  );
}
