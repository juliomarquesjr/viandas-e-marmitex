import * as React from "react";
import { parseFormatting, type FormatNode } from "@/lib/messages/format";
import { splitLinks } from "@/lib/messages/links";

/** Endereços viram link azul, como no WhatsApp, e abrem em nova guia. */
function withLinks(text: string, key: string): React.ReactNode[] {
  return splitLinks(text).map((part, i) =>
    part.href ? (
      <a
        key={`${key}l${i}`}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[#027eb5] underline [overflow-wrap:anywhere] hover:text-[#01587f]"
      >
        {part.text}
      </a>
    ) : (
      <React.Fragment key={`${key}t${i}`}>{part.text}</React.Fragment>
    )
  );
}

function render(nodes: FormatNode[], keyPrefix = ""): React.ReactNode[] {
  return nodes.map((node, i) => {
    const key = `${keyPrefix}${i}`;
    if (node.type === "text") return <React.Fragment key={key}>{withLinks(node.text, key)}</React.Fragment>;
    if (node.type === "mono") return <code key={key} className="rounded bg-black/5 px-1 font-mono text-[0.92em]">{node.text}</code>;
    const children = render(node.children, `${key}.`);
    if (node.type === "bold") return <strong key={key}>{children}</strong>;
    if (node.type === "italic") return <em key={key}>{children}</em>;
    return <s key={key}>{children}</s>;
  });
}

/** O texto como o WhatsApp mostra: *negrito*, _itálico_, ~tachado~ e ```mono``` já aplicados. */
export function FormattedText({ text }: { text: string }) {
  return <>{render(parseFormatting(text))}</>;
}

/** Balão de mensagem enviada, com a formatação aplicada. */
export function WhatsAppBubble({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className="rounded-2xl bg-[#e7ddd3] p-3">
      <div className={`ml-auto max-w-[92%] whitespace-pre-wrap break-words rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3 py-2 text-[13px] leading-relaxed text-slate-900 shadow-sm ${className}`}>
        <FormattedText text={text} />
      </div>
    </div>
  );
}
