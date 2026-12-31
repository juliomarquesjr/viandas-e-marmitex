import { Check, Pencil } from "lucide-react";

/** Publicado, Rascunho ou Sem cardápio, com a mesma cor em toda a tela. */
export function StatusPill({ status }: { status: "draft" | "published" | "none" }) {
  const base = "inline-flex w-fit flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-bold leading-none";
  if (status === "none") return <span className={`${base} bg-[color:var(--muted)] text-[color:var(--muted-foreground-strong)]`}>Sem cardápio</span>;
  const published = status === "published";
  const Icon = published ? Check : Pencil;
  const tone = published ? "faturado" : "pronto";
  return (
    <span className={base} style={{ background: `var(--state-${tone}-bg)`, color: `var(--state-${tone}-fg)` }}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {published ? "Publicado" : "Rascunho"}
    </span>
  );
}
