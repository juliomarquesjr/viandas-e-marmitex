/** Conversões do campo de data (DateField). O valor é sempre "AAAA-MM-DD", como no <input type="date">, sem fuso. */

import { localDateString as toKey } from "./date-range";

export { toKey };

/** Data local ao meio-dia (longe de qualquer virada de fuso), ou null se o dia não existe. */
export function fromKey(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return toKey(d) === key ? d : null;
}

/** "2027-01-30" -> "30/01/2027" */
export function keyToText(key: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** "30/01/2027", "3/1/2027" ou "2027-01-30" -> "2027-01-30"; null enquanto incompleto ou se o dia não existe. */
export function textToKey(text: string): string | null {
  const iso = text.trim();
  if (fromKey(iso)) return iso;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(iso);
  if (!m || Number(m[3]) < 1900) return null;
  const key = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return fromKey(key) ? key : null;
}

/** Põe as barras enquanto a pessoa digita no fim do texto: "3001" -> "30/01/", "3/" -> "03/". */
export function maskText(text: string): string {
  const digits = text.replace(/(^|\/)(\d)\/$/, "$10$2").replace(/\D/g, "").slice(0, 8);
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)];
  if (digits.length < 2) return parts[0];
  if (digits.length < 4) return `${parts[0]}/${parts[1]}`;
  return parts.join("/");
}
