"use client";

import { BrandBackdrop } from "@/app/components/BrandBackdrop";
import { TwoFactorSetup } from "@/app/components/two-factor/TwoFactorSetup";
import { useToast } from "@/app/components/Toast";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import {
  forgetLogin,
  migrateLegacyDesktopLogin,
  profileFirstName,
  profileInitials,
  profileLabel,
  rememberLogin,
  type LoginMethod,
  type RecentLogin,
} from "@/lib/auth/recent-logins";
import {
  isSecondStep,
  TWO_FACTOR_LOGIN,
  TWO_FACTOR_MESSAGES,
  type PendingLogin,
  type SecondStepReason,
} from "@/lib/two-factor/errors";
import { Eye, EyeOff, ScanFace } from "lucide-react";
import { signIn, useSession } from "next-auth/react";
import { homePageFor } from "@/lib/profile/rules";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AuthPanelFooter } from "../components/AuthPanelFooter";
import { AuthThemeToggle } from "../components/AuthThemeToggle";
import { FacialLogin } from "../components/FacialLogin";
import { ProfileList } from "../components/ProfileList";
import { TwoFactorStep } from "../components/TwoFactorStep";

type LoginView = "credentials" | "facial" | "code" | "setup";

export default function LoginPage() {
  const { showToast } = useToast();
  const router = useRouter();
  const { data: session, status } = useSession();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/admin";

  const [profiles, setProfiles] = useState<RecentLogin[]>([]);
  const [activeEmail, setActiveEmail] = useState<string | null>(null);
  const [manualActive, setManualActive] = useState(false);
  const [view, setView] = useState<LoginView>("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState<PendingLogin | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);

  const passwordRef = useRef<HTMLInputElement>(null);

  const activeProfile =
    !manualActive && activeEmail
      ? profiles.find((profile) => profile.email === activeEmail) ?? null
      : null;

  useEffect(() => {
    // No cadastro obrigatório a sessão nasce antes de a pessoa guardar os códigos de recuperação
    if (status === "authenticated" && view !== "setup") {
      router.push(homePageFor(session?.user?.role, session?.user?.homePage));
    }
  }, [status, session, router, view]);

  // Perfis vêm do armazenamento local deste dispositivo, não do servidor.
  useEffect(() => {
    const storedProfiles = migrateLegacyDesktopLogin();

    setProfiles(storedProfiles);

    if (storedProfiles.length > 0) {
      setActiveEmail(storedProfiles[0].email);
      // `autoFocus` não pega aqui: os perfis chegam depois da primeira renderização.
      window.requestAnimationFrame(() => passwordRef.current?.focus());
    } else {
      setManualActive(true);
    }
  }, []);

  const handleSelectProfile = useCallback((selectedEmail: string) => {
    setManualActive(false);
    setActiveEmail(selectedEmail);
    setPassword("");
    setShowPassword(false);
    window.requestAnimationFrame(() => passwordRef.current?.focus());
  }, []);

  const handleSelectManual = useCallback(() => {
    setManualActive(true);
    setActiveEmail(null);
    setEmail("");
    setPassword("");
    setShowPassword(false);
  }, []);

  const handleForgetProfile = useCallback(
    (forgottenEmail: string) => {
      const remaining = forgetLogin(forgottenEmail);
      setProfiles(remaining);

      if (activeEmail !== forgottenEmail) {
        return;
      }

      if (remaining.length > 0) {
        setActiveEmail(remaining[0].email);
      } else {
        setActiveEmail(null);
        setManualActive(true);
      }
    },
    [activeEmail]
  );

  /** Sessão criada: guarda o perfil neste dispositivo e sai da tela de login. */
  const finishLogin = async (method: LoginMethod, targetEmail: string) => {
    const sessionResponse = await fetch("/api/auth/session");
    const sessionData = await sessionResponse.json();
    const user = sessionData?.user;

    rememberLogin({
      email: user?.email ?? targetEmail,
      name: user?.name ?? null,
      role: user?.role ?? null,
      image: user?.image ?? null,
      method,
    });

    // Quem tentou abrir uma tela específica volta para ela; sem isso, vale a página inicial do perfil
    const askedFor = callbackUrl && !["/admin", "/auth/login"].includes(callbackUrl) ? callbackUrl : null;
    const redirectUrl = user?.role !== "pdv" && askedFor ? askedFor : homePageFor(user?.role, user?.homePage);

    window.location.href = redirectUrl;
  };

  /** A senha ou o rosto conferiu, mas falta o segundo passo. */
  const goToSecondStep = useCallback((credentials: PendingLogin, reason: SecondStepReason) => {
    setPending(credentials);
    setStepError(null);
    setView(reason === TWO_FACTOR_LOGIN.setup ? "setup" : "code");
  }, []);

  const backToCredentials = () => {
    setPending(null);
    setPassword("");
    setView("credentials");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    const targetEmail = manualActive ? email.trim() : activeProfile?.email ?? "";

    if (!targetEmail) {
      return;
    }

    setLoading(true);

    try {
      const result = await signIn("credentials", {
        email: targetEmail,
        password,
        redirect: false,
      });

      if (isSecondStep(result?.error)) {
        goToSecondStep({ email: targetEmail, password, method: "password" }, result.error);
        setLoading(false);
        return;
      }

      if (result?.error) {
        showToast(
          "Credenciais inválidas. Verifique seu e-mail e senha.",
          "error",
          "Acesso negado"
        );
        setPassword("");
        setLoading(false);
        passwordRef.current?.focus();
        return;
      }

      await finishLogin("password", targetEmail);
    } catch {
      showToast(
        "Ocorreu um erro ao fazer login. Tente novamente.",
        "error",
        "Erro de autenticação"
      );
      setLoading(false);
    }
  };

  const handleCode = async (code: string, remember: boolean) => {
    if (!pending) return;

    setLoading(true);
    setStepError(null);

    try {
      const result = await signIn("credentials", {
        email: pending.email,
        password: pending.password,
        code,
        remember: String(remember),
        redirect: false,
      });

      if (!result?.error) {
        await finishLogin(pending.method, pending.email);
        return;
      }

      if (result.error === TWO_FACTOR_LOGIN.invalid) {
        setStepError(TWO_FACTOR_MESSAGES.invalid);
      } else if (result.error === TWO_FACTOR_LOGIN.locked) {
        setStepError(TWO_FACTOR_MESSAGES.locked);
      } else {
        // O reconhecimento do rosto vale por 5 minutos; passado isso, é preciso entrar de novo
        showToast("Sua entrada expirou. Entre de novo.", "error", "Acesso negado");
        backToCredentials();
      }
    } catch {
      setStepError("Ocorreu um erro ao fazer login. Tente novamente.");
    }

    setLoading(false);
  };

  if (status === "authenticated" && view !== "setup") {
    return null;
  }

  const isSetup = view === "setup" && !!pending;
  // No segundo passo a pessoa já se identificou: a lista de perfis só atrapalharia
  const hasProfiles = profiles.length > 0 && !(view === "code" || view === "setup");
  const isFacial = view === "facial";

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden px-6 pb-10 pt-20 sm:pt-10">
      <BrandBackdrop />

      <div className="absolute right-6 top-6 z-20">
        <AuthThemeToggle />
      </div>

      {/* Painel dividido: lista de perfis à esquerda, autenticação à direita. */}
      <div
        className={`relative z-10 flex w-full flex-col overflow-hidden rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] shadow-[var(--auth-panel-shadow)] transition-[height] duration-300 md:flex-row ${
          hasProfiles ? "max-w-[900px]" : "max-w-[460px]"
        } ${isFacial ? "md:h-[620px]" : isSetup || view === "code" ? "" : "md:h-[560px]"}`}
      >
        {hasProfiles ? (
          <aside className="flex shrink-0 flex-col border-b border-[color:var(--border)] bg-[color:var(--auth-aside-bg)] md:w-[340px] md:border-b-0 md:border-r">
            <div className="flex h-[76px] shrink-0 items-center gap-[11px] border-b border-[color:var(--border)] px-5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary">
                <Image
                  src="/img/icon.png"
                  alt=""
                  width={24}
                  height={24}
                  className="rounded-full"
                  priority
                />
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-semibold tracking-tight text-[color:var(--foreground)]">
                  Comida Caseira
                </span>
                <span className="text-[11px] text-[color:var(--auth-fg-subtle)]">
                  Sistema de gestão
                </span>
              </span>
            </div>

            <ProfileList
              profiles={profiles}
              activeEmail={activeEmail}
              manualActive={manualActive}
              onSelect={handleSelectProfile}
              onSelectManual={handleSelectManual}
              onForget={handleForgetProfile}
            />
          </aside>
        ) : null}

        <div className="flex min-w-0 flex-grow flex-col">
          <div className="flex flex-grow flex-col justify-center px-8 py-8 sm:px-11">
            {isSetup ? (
              <>
                <h1 className="text-xl font-semibold tracking-tight text-[color:var(--foreground)]">
                  Ative a verificação em duas etapas
                </h1>
                <p className="mb-5 mt-1 text-[13px] text-[color:var(--muted-foreground)]">
                  Ela é obrigatória para administradores. Leva um minuto.
                </p>
                <TwoFactorSetup
                  credentials={pending}
                  onEnabled={async (code) => {
                    await signIn("credentials", { ...pending, code, redirect: false });
                  }}
                  onDone={async () => {
                    const session = await fetch("/api/auth/session").then((response) => response.json());
                    if (session?.user) await finishLogin(pending.method, pending.email);
                    else goToSecondStep(pending, TWO_FACTOR_LOGIN.required);
                  }}
                  onCancel={() => window.location.reload()}
                />
              </>
            ) : view === "code" ? (
              <TwoFactorStep
                account={pending?.email ?? ""}
                loading={loading}
                error={stepError}
                onSubmit={handleCode}
                onCancel={backToCredentials}
              />
            ) : isFacial ? (
              <FacialLogin
                profile={activeProfile}
                onSecondStep={goToSecondStep}
                onCancel={() => setView("credentials")}
              />
            ) : (
              <>
                {activeProfile ? (
                  <div className="flex items-center gap-3.5">
                    {activeProfile.image ? (
                      <Image
                        src={activeProfile.image}
                        alt=""
                        width={52}
                        height={52}
                        className="h-[52px] w-[52px] shrink-0 rounded-full object-cover"
                        unoptimized
                      />
                    ) : (
                      <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-primary text-[17px] font-semibold text-white">
                        {profileInitials(activeProfile)}
                      </span>
                    )}
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-xl font-semibold tracking-tight text-[color:var(--foreground)]">
                        {profileLabel(activeProfile)}
                      </span>
                      <span className="truncate text-[13px] text-[color:var(--muted-foreground)]">
                        {activeProfile.email}
                      </span>
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {!hasProfiles ? (
                      <span className="mb-3 flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-primary">
                        <Image
                          src="/img/icon.png"
                          alt=""
                          width={28}
                          height={28}
                          className="rounded-full"
                          priority
                        />
                      </span>
                    ) : null}
                    <span className="text-xl font-semibold tracking-tight text-[color:var(--foreground)]">
                      {hasProfiles ? "Entrar com outro e-mail" : "Entrar no sistema"}
                    </span>
                    <span className="text-[13px] text-[color:var(--muted-foreground)]">
                      Informe e-mail e senha para continuar.
                    </span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="mt-8 flex flex-col">
                  {manualActive ? (
                    <div className="mb-4 flex flex-col gap-1.5">
                      <label htmlFor="email" className="text-sm font-medium text-[color:var(--foreground)]">
                        E-mail
                      </label>
                      <Input
                        id="email"
                        type="email"
                        autoComplete="username"
                        placeholder="seu@email.com"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        inputSize="lg"
                        className="border-[color:var(--auth-field-border)] bg-[color:var(--auth-field-bg)] text-[color:var(--foreground)] hover:border-[color:var(--border-dark)]"
                        required
                        autoFocus
                      />
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="password" className="text-sm font-medium text-[color:var(--foreground)]">
                      Senha
                    </label>
                    <div className="relative">
                      <Input
                        id="password"
                        ref={passwordRef}
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        placeholder="Digite sua senha"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        inputSize="lg"
                        className="pr-12 border-[color:var(--auth-field-border)] bg-[color:var(--auth-field-bg)] text-[color:var(--foreground)] hover:border-[color:var(--border-dark)]"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((current) => !current)}
                        aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                        className="absolute right-3 top-6 -translate-y-1/2 rounded-md p-1 text-[color:var(--muted-foreground)] transition-colors duration-150 hover:text-[color:var(--foreground)]"
                      >
                        {showPassword ? (
                          <EyeOff className="h-[18px] w-[18px]" />
                        ) : (
                          <Eye className="h-[18px] w-[18px]" />
                        )}
                      </button>
                    </div>
                  </div>

                  <Button type="submit" size="lg" className="mt-4" loading={loading}>
                    {loading
                      ? "Entrando..."
                      : activeProfile
                        ? `Entrar como ${profileFirstName(activeProfile)}`
                        : "Entrar"}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    className="mt-2.5 h-11"
                    onClick={() => setView("facial")}
                    leftIcon={<ScanFace className="h-[18px] w-[18px]" />}
                  >
                    Entrar pelo rosto
                  </Button>
                </form>
              </>
            )}
          </div>

          <AuthPanelFooter />
        </div>
      </div>
    </div>
  );
}
