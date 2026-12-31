import { Camera, ChefHat, User } from "lucide-react";

interface ProfileBadgeProps {
  name: string;
  jobTitle: string;
  roleLabel: string;
  photo?: string;
  memberSince?: string;
  lastLoginAt?: string | null;
  /** Ausente quando a pessoa não pode trocar a foto. */
  onChangePhoto?: () => void;
}

const monthYear = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { month: "2-digit", year: "numeric" });

function lastAccess(iso: string) {
  const date = new Date(iso);
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const today = date.toDateString() === new Date().toDateString();
  return `${today ? "hoje" : date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}, ${time}`;
}

/** O crachá: mostra a pessoa como a equipe a vê e muda enquanto ela digita. A cor acompanha o tema escolhido. */
export function ProfileBadge({ name, jobTitle, roleLabel, photo, memberSince, lastLoginAt, onChangePhoto }: ProfileBadgeProps) {
  const initials = name.split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase();
  return (
    <div
      className="flex flex-col gap-3.5 rounded-2xl px-5 pb-4 pt-3.5 text-white shadow-lg"
      style={{ background: "color-mix(in srgb, var(--primary) 62%, black)" }}
    >
      <span aria-hidden className="h-2.5 w-14 self-center rounded-full bg-[color:var(--background)]" />
      <div className="flex items-center justify-between gap-3 text-[13px] font-medium text-white/85">
        <span className="flex items-center gap-2">
          <ChefHat className="h-4 w-4" aria-hidden />
          Comida Caseira
        </span>
        <span>{roleLabel}</span>
      </div>
      <div className="flex items-center gap-5">
        <div className="relative shrink-0">
          <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl bg-white/15 text-3xl font-semibold">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="Sua foto" className="h-full w-full object-cover" />
            ) : (
              initials || <User className="h-9 w-9" aria-hidden />
            )}
          </div>
          {onChangePhoto ? (
            <button
              type="button"
              onClick={onChangePhoto}
              aria-label={photo ? "Alterar foto" : "Adicionar foto"}
              title={photo ? "Alterar foto" : "Adicionar foto"}
              className="absolute -bottom-3 -right-3 flex h-11 w-11 items-center justify-center rounded-full bg-white text-slate-900 shadow-md transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black/40"
            >
              <Camera className="h-[18px] w-[18px]" />
            </button>
          ) : null}
        </div>
        <div className="min-w-0">
          <p className="line-clamp-2 text-[28px] font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{name}</p>
          {jobTitle ? <p className="mt-0.5 text-base text-white/85 [overflow-wrap:anywhere]">{jobTitle}</p> : null}
        </div>
      </div>
      <div className="mt-1 flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-white/25 pt-3 text-xs text-white/85">
        <span>{memberSince ? `Na equipe desde ${monthYear(memberSince)}` : "\u00a0"}</span>
        {lastLoginAt ? <span>Último acesso {lastAccess(lastLoginAt)}</span> : null}
      </div>
    </div>
  );
}
