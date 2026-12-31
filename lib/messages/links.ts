// Endereços dentro de uma mensagem (puro, testado em tests/message-links.test.ts).

export interface LinkPart {
  text: string;
  /** Endereço completo, só http(s); ausente quando o trecho é texto comum. */
  href?: string;
}

// Sem "https://" nem "www.", só vale com caminho (wa.me/55…) ou terminando em .com.br:
// "chegou.com certeza" é erro de digitação, não endereço. E-mail não entra.
const URL_SOURCE =
  "https?:\\/\\/[^\\s<>\"]+" +
  "|(?<![\\p{L}\\p{N}@._/-])(?:" +
  "www\\.[^\\s<>\"]+\\.[^\\s<>\"]+" +
  "|(?:[a-z0-9-]+\\.)+(?:com\\.br(?![\\p{L}\\p{N}@-])(?:[/?#][^\\s<>\"]*)?|(?:com|br|net|org|me|gl|app|io|link|be|ly|co|ee)\\/[^\\s<>\"]+)" +
  ")";

/** Pontuação da frase no fim não faz parte do endereço; ")" só fica se foi aberto dentro dele. */
function trimEnd(url: string): string {
  for (;;) {
    const last = url[url.length - 1];
    const opened = url.split("(").length;
    const closed = url.split(")").length;
    if (/[.,;:!?'”’»\]}…]/.test(last) || (last === ")" && closed > opened)) url = url.slice(0, -1);
    else return url;
  }
}

function hrefOf(url: string): string | null {
  try {
    const parsed = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Onde cada endereço começa e termina no texto. */
export function findLinks(text: string): { start: number; end: number; href: string }[] {
  const found: { start: number; end: number; href: string }[] = [];
  for (const m of text.matchAll(new RegExp(URL_SOURCE, "giu"))) {
    const url = trimEnd(m[0]);
    const href = hrefOf(url);
    if (href) found.push({ start: m.index, end: m.index + url.length, href });
  }
  return found;
}

/** Separa o texto em trechos comuns e endereços, na ordem. */
export function splitLinks(text: string): LinkPart[] {
  const parts: LinkPart[] = [];
  let last = 0;
  for (const { start, end, href } of findLinks(text)) {
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: text.slice(start, end), href });
    last = end;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
