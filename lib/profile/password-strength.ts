export type StrengthLevel = 1 | 2 | 3 | 4;

export interface PasswordStrength {
  level: StrengthLevel;
  label: "Fraca" | "Razoável" | "Boa" | "Forte";
  /** O que mais ajudaria agora. Vazio quando já está forte. */
  tip: string;
}

export const MIN_PASSWORD_LENGTH = 6;
const LONG_ENOUGH = 12;
const LABELS = { 1: "Fraca", 2: "Razoável", 3: "Boa", 4: "Forte" } as const;

const COMMON = ["password", "marmitex", "marmita", "viandas", "sabores", "qwerty", "mudar", "admin", "senha", "asdf"];
const SEQUENCES = ["0123456789", "9876543210", "abcdefghijklmnopqrstuvwxyz"];

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Troca cada trecho fácil de adivinhar por um único caractere: ele quase não conta para a força. */
function collapsePredictable(password: string, personal: string[]): string {
  let text = plain(password);
  const words = [...personal.flatMap((value) => plain(value).split(/[^a-z0-9]+/)), ...COMMON].filter((word) => word.length >= 3);
  for (const word of words) text = text.replaceAll(word, "~");
  text = text.replace(/(19|20)\d{2}/g, "~").replace(/(.)\1{2,}/g, "~");
  for (const sequence of SEQUENCES) {
    for (let size = sequence.length; size >= 3; size--) {
      for (let start = 0; start + size <= sequence.length; start++) text = text.replaceAll(sequence.slice(start, start + size), "~");
    }
  }
  return text;
}

/**
 * Estimativa para orientar quem escolhe a senha; não é regra de aceitação (essa é só o tamanho mínimo).
 * `personal`: nome e e-mail da pessoa, que não deveriam estar na senha.
 */
export function passwordStrength(password: string, personal: string[] = []): PasswordStrength {
  const collapsed = collapsePredictable(password, personal);
  const pool =
    (/\p{Ll}/u.test(password) ? 26 : 0) +
    (/\p{Lu}/u.test(password) ? 26 : 0) +
    (/\d/.test(password) ? 10 : 0) +
    (/[^\p{L}\d]/u.test(password) ? 33 : 0);
  const bits = pool ? collapsed.length * Math.log2(pool) : 0;
  const level: StrengthLevel = password.length < MIN_PASSWORD_LENGTH || bits < 36 ? 1 : bits < 50 ? 2 : bits < 65 ? 3 : 4;

  let tip = "";
  if (password.length < MIN_PASSWORD_LENGTH) tip = `Use pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  else if (level < 4 && collapsed.includes("~") && !password.includes("~")) tip = "Evite nomes, datas e sequências como 123.";
  else if (level < 4 && password.length < LONG_ENOUGH) tip = `Com ${LONG_ENOUGH} caracteres ou mais, ela fica mais forte.`;
  else if (level < 4) tip = "Misture letras, números e símbolos.";
  return { level, label: LABELS[level], tip };
}
