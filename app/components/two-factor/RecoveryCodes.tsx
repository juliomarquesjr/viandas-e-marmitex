"use client";

import { Button } from "@/app/components/ui/button";
import { Copy, Download } from "lucide-react";
import { useState } from "react";

/** Mostra os códigos de recuperação uma única vez, com copiar e baixar. */
export function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
    } catch {
      // Sem permissão para a área de transferência: os códigos seguem na tela e no botão de baixar
    }
  };

  const download = () => {
    const text = `Códigos de recuperação do Viandas e Marmitex\nCada código funciona uma única vez.\n\n${codes.join("\n")}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "codigos-de-recuperacao.txt";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-base font-semibold text-[color:var(--foreground)]">Guarde seus códigos de recuperação</p>
        <p className="mt-1 text-sm text-[color:var(--muted-foreground)]">
          Se você perder o celular, um destes códigos substitui o do aplicativo. Cada um funciona uma vez, e eles não
          aparecem de novo.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-x-4 gap-y-1.5 rounded-lg border border-[color:var(--border)] bg-[color:var(--muted)] p-4 font-mono text-[13px] text-[color:var(--foreground)] sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={copy} leftIcon={<Copy className="h-4 w-4" />}>
          {copied ? "Copiados" : "Copiar"}
        </Button>
        <Button type="button" variant="outline" onClick={download} leftIcon={<Download className="h-4 w-4" />}>
          Baixar
        </Button>
      </div>
      <Button type="button" onClick={onDone}>
        Já guardei os códigos
      </Button>
    </div>
  );
}
