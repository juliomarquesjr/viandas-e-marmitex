import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'crypto';
import { base32Encode } from './totp';

/**
 * Chave que cifra os segredos. Por padrão deriva de NEXTAUTH_SECRET: trocar essa variável invalida os
 * aplicativos já cadastrados (os códigos de recuperação continuam valendo). TWO_FACTOR_ENCRYPTION_KEY separa as duas.
 */
function encryptionKey(): Buffer {
  const base = process.env.TWO_FACTOR_ENCRYPTION_KEY || process.env.NEXTAUTH_SECRET;
  if (!base) throw new Error('NEXTAUTH_SECRET não definida');
  return Buffer.from(hkdfSync('sha256', base, '', 'viandas-two-factor', 32));
}

// O id do usuário entra como dado autenticado: um segredo copiado para outra conta não decifra
export function encryptSecret(secret: string, userId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv).setAAD(Buffer.from(userId));
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

export function decryptSecret(stored: string, userId: string): string {
  const raw = Buffer.from(stored, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), raw.subarray(0, 12), { authTagLength: 16 })
    .setAAD(Buffer.from(userId))
    .setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}

// Os valores têm 80 bits ou mais de acaso, então um hash simples já impede descobrir o original
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const normalizeRecoveryCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

export function generateRecoveryCode(): string {
  return base32Encode(randomBytes(10)).match(/.{4}/g)!.join('-');
}
