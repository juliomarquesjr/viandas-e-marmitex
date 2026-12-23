"use client";

import { formatCurrency } from "../lib/preOrderView";

interface MoneyBoardProps {
  openCents: number;
  dueCents: number;
  compact?: boolean;
}

/**
 * O dinheiro do recorte, separado do resto do cabeçalho.
 *
 * São duas leituras diferentes e a separação é o ponto: "em aberto" é o que
 * ainda não fechou, "na rua" é o que já foi entregue e não voltou como caixa.
 * O segundo é um subconjunto do primeiro, por isso o divisor entre eles em vez
 * de dois cartões soltos.
 */
export function MoneyBoard({ openCents, dueCents, compact = false }: MoneyBoardProps) {
  return (
    <dl className="flex shrink-0 items-stretch overflow-hidden rounded-xl border border-[color:var(--border)] bg-[color:var(--card)]">
      <Figure label="Em aberto" value={formatCurrency(openCents)} compact={compact} />
      <span aria-hidden="true" className="w-px shrink-0 bg-[color:var(--border)]" />
      <Figure
        label="Na rua"
        value={formatCurrency(dueCents)}
        tone={dueCents > 0 ? "var(--state-cobrar)" : undefined}
        compact={compact}
      />
    </dl>
  );
}

function Figure({ label, value, tone, compact = false }: { label: string; value: string; tone?: string; compact?: boolean }) {
  return (
    <div className={compact ? "flex flex-col justify-center px-2.5 py-1" : "flex flex-col justify-center px-3.5 py-1.5"}>
      <dt className="text-[10px] font-bold uppercase tracking-[0.1em] text-[color:var(--muted-foreground-strong)]">
        {label}
      </dt>
      <dd
        className={compact ? "mt-0.5 whitespace-nowrap text-sm font-bold leading-none tabular-nums tracking-tight" : "mt-0.5 whitespace-nowrap text-[15px] font-bold leading-none tabular-nums tracking-tight"}
        style={{ color: tone ?? "var(--foreground)" }}
      >
        {value}
      </dd>
    </div>
  );
}
