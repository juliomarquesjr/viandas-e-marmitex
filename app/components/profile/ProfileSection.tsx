import { cn } from "@/lib/utils";
import { ChevronDown, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface ProfileSectionProps {
  id: string;
  icon: LucideIcon;
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/** Uma seção que abre e fecha. O conteúdo fica montado, para fechar não perder o que está em andamento. */
export function ProfileSection({ id, icon: Icon, title, summary, open, onToggle, children }: ProfileSectionProps) {
  return (
    <section className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)]">
      <h3>
        <button
          type="button"
          id={`profile-${id}-button`}
          aria-expanded={open}
          aria-controls={`profile-${id}`}
          onClick={onToggle}
          className="flex min-h-16 w-full items-center gap-3.5 rounded-2xl px-4 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        >
          <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-[color:var(--foreground)]">{title}</span>
            <span className="block text-[13px] text-[color:var(--muted-foreground)]">{summary}</span>
          </span>
          <ChevronDown
            className={cn("h-[18px] w-[18px] shrink-0 text-[color:var(--muted-foreground)] transition-transform motion-reduce:transition-none", open && "rotate-180")}
            aria-hidden
          />
        </button>
      </h3>
      <div id={`profile-${id}`} role="region" aria-labelledby={`profile-${id}-button`} hidden={!open} className="px-4 pb-5 pt-1">
        {children}
      </div>
    </section>
  );
}
