import { cookies } from 'next/headers';
import { randomBytes } from 'crypto';
import { USE_SECURE_COOKIES } from '@/lib/customer-session-cookie';
import prisma from '@/lib/prisma';
import { decryptSecret, encryptSecret, generateRecoveryCode, hashToken, normalizeRecoveryCode } from './crypto';
import { describeDevice } from './device-label';
import { generateSecret, matchTotp } from './totp';

export const MAX_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;
export const RECOVERY_CODE_COUNT = 10;
const POLICY_KEY = 'security_2fa_admin_required_from';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Por quantos dias um navegador lembrado dispensa o código. */
export const trustedDays = (role: string) => (role === 'admin' ? 30 : 60);

const errorCode = (error: unknown) => (error as { code?: string } | null)?.code;

/** Chave de emergência: com TWO_FACTOR_DISABLED=true ninguém precisa do segundo passo. */
const isSwitchedOff = () => process.env.TWO_FACTOR_DISABLED === 'true';

/**
 * Lê o cadastro de 2FA. `available: false` = recurso desligado ou tabelas ainda não criadas neste banco;
 * nesse caso o login segue só com a senha. Qualquer outro erro sobe e impede o login.
 */
export async function loadTwoFactor(userId: string) {
  if (isSwitchedOff()) return { available: false as const, record: null };
  try {
    return { available: true as const, record: await prisma.userTwoFactor.findUnique({ where: { userId } }) };
  } catch (error) {
    if (errorCode(error) === 'P2021') return { available: false as const, record: null };
    throw error;
  }
}

/** Ids, entre os informados, com a verificação ativa. */
export async function enabledUserIds(userIds: string[]): Promise<Set<string>> {
  try {
    const rows = await prisma.userTwoFactor.findMany({
      where: { userId: { in: userIds }, enabledAt: { not: null } },
      select: { userId: true },
    });
    return new Set(rows.map((row) => row.userId));
  } catch (error) {
    if (errorCode(error) === 'P2021') return new Set();
    throw error;
  }
}

// --- Exigência para administradores ---

/** Data a partir da qual administradores precisam da verificação; null = opcional para todos. */
export async function getRequiredFrom(): Promise<Date | null> {
  const config = await prisma.systemConfig.findUnique({ where: { key: POLICY_KEY } });
  const date = config?.value ? new Date(config.value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

/** `day` no formato AAAA-MM-DD (dia do negócio, horário de Brasília) ou null para desligar. */
export async function setRequiredFrom(day: string | null) {
  const value = day ? `${day}T00:00:00-03:00` : null;
  await prisma.systemConfig.upsert({
    where: { key: POLICY_KEY },
    update: { value },
    create: { key: POLICY_KEY, value, category: 'security' },
  });
}

export async function isRequiredNow(role: string): Promise<boolean> {
  if (role !== 'admin') return false;
  const from = await getRequiredFrom();
  return !!from && from.getTime() <= Date.now();
}

// --- Cadastro ---

/** Começa (ou recomeça) o cadastro. Devolve null se a verificação já está ativa. */
export async function startSetup(userId: string): Promise<string | null> {
  const secret = generateSecret();
  try {
    await prisma.$transaction([
      prisma.userTwoFactor.deleteMany({ where: { userId, enabledAt: null } }),
      prisma.userTwoFactor.create({ data: { userId, secretEncrypted: encryptSecret(secret, userId) } }),
    ]);
    return secret;
  } catch (error) {
    if (errorCode(error) === 'P2002') return null;
    throw error;
  }
}

function newRecoveryCodes(userId: string) {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode);
  return { codes, rows: codes.map((code) => ({ userId, codeHash: hashToken(normalizeRecoveryCode(code)) })) };
}

/** Confirma o cadastro com o primeiro código do app. Devolve os códigos de recuperação, ou null se o código não confere. */
export async function finishSetup(userId: string, code: string): Promise<string[] | null> {
  const record = await prisma.userTwoFactor.findUnique({ where: { userId } });
  if (!record || record.enabledAt) return null;
  // lastUsedStep não é gravado aqui: no cadastro obrigatório, este mesmo código conclui o login em seguida
  if (matchTotp(decryptSecret(record.secretEncrypted, userId), code) === null) return null;

  const { codes, rows } = newRecoveryCodes(userId);
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.userTwoFactor.updateMany({
      where: { userId, enabledAt: null, secretEncrypted: record.secretEncrypted },
      data: { enabledAt: new Date() },
    });
    if (count === 0) return null;
    await tx.userRecoveryCode.createMany({ data: rows });
    return codes;
  });
}

export async function replaceRecoveryCodes(userId: string): Promise<string[]> {
  const { codes, rows } = newRecoveryCodes(userId);
  await prisma.$transaction([
    prisma.userRecoveryCode.deleteMany({ where: { userId } }),
    prisma.userRecoveryCode.createMany({ data: rows }),
  ]);
  return codes;
}

/** Desliga a verificação; códigos de recuperação e dispositivos lembrados caem junto (cascade). */
export async function removeTwoFactor(userId: string) {
  await prisma.userTwoFactor.deleteMany({ where: { userId } });
}

// --- Conferência do código ---

export type SecondFactorResult = 'ok' | 'invalid' | 'locked';

async function acceptCode(userId: string, input: string): Promise<boolean> {
  const code = input.replace(/\s/g, '');
  if (/^\d{6}$/.test(code)) {
    const record = await prisma.userTwoFactor.findUniqueOrThrow({ where: { userId } });
    let secret: string;
    try {
      secret = decryptSecret(record.secretEncrypted, userId);
    } catch {
      console.error('[2FA] Segredo não decifra: a chave de criptografia mudou? Use um código de recuperação.');
      return false;
    }
    const step = matchTotp(secret, code);
    if (step === null) return false;
    // A condição no próprio UPDATE garante que duas requisições simultâneas não usem o mesmo código
    const { count } = await prisma.userTwoFactor.updateMany({
      where: { userId, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }] },
      data: { lastUsedStep: step },
    });
    return count === 1;
  }

  const { count } = await prisma.userRecoveryCode.updateMany({
    where: { userId, codeHash: hashToken(normalizeRecoveryCode(code)), usedAt: null },
    data: { usedAt: new Date() },
  });
  return count === 1;
}

/**
 * Confere o código do app ou um código de recuperação. A tentativa é contada no banco ANTES da conferência:
 * na Vercel cada instância tem a sua memória, e requisições em paralelo não podem furar o limite.
 */
export async function verifySecondFactor(userId: string, input: string): Promise<SecondFactorResult> {
  await prisma.userTwoFactor.updateMany({
    where: { userId, lockedUntil: { lte: new Date() } },
    data: { failedAttempts: 0, lockedUntil: null },
  });
  const { count } = await prisma.userTwoFactor.updateMany({
    where: { userId, enabledAt: { not: null }, failedAttempts: { lt: MAX_ATTEMPTS } },
    data: { failedAttempts: { increment: 1 } },
  });

  if (count === 1 && (await acceptCode(userId, input))) {
    await prisma.userTwoFactor.updateMany({ where: { userId }, data: { failedAttempts: 0, lockedUntil: null } });
    return 'ok';
  }

  const locked = await prisma.userTwoFactor.updateMany({
    where: { userId, failedAttempts: { gte: MAX_ATTEMPTS }, lockedUntil: null },
    data: { lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60 * 1000) },
  });
  return count === 0 || locked.count === 1 ? 'locked' : 'invalid';
}

// --- Dispositivos lembrados ---

// Um cookie por usuário: no computador do caixa, o de um não serve para o outro
const deviceCookieName = (userId: string) =>
  `${USE_SECURE_COOKIES ? '__Secure-' : ''}viandas.2fa-${hashToken(userId).slice(0, 12)}`;

const trustedSince = (role: string) => new Date(Date.now() - trustedDays(role) * DAY_MS);

async function currentDeviceHash(userId: string): Promise<string | null> {
  const token = (await cookies()).get(deviceCookieName(userId))?.value;
  return token ? hashToken(token) : null;
}

export async function isTrustedDevice(userId: string, role: string): Promise<boolean> {
  const tokenHash = await currentDeviceHash(userId);
  if (!tokenHash) return false;
  const { count } = await prisma.userTrustedDevice.updateMany({
    where: { userId, tokenHash, createdAt: { gt: trustedSince(role) } },
    data: { lastUsedAt: new Date() },
  });
  return count === 1;
}

export async function trustThisDevice(userId: string, role: string, userAgent: string | null) {
  const token = randomBytes(32).toString('hex');
  const previous = await currentDeviceHash(userId);
  await prisma.$transaction([
    prisma.userTrustedDevice.deleteMany({
      where: { userId, OR: [{ createdAt: { lte: trustedSince(role) } }, ...(previous ? [{ tokenHash: previous }] : [])] },
    }),
    prisma.userTrustedDevice.create({
      data: { userId, tokenHash: hashToken(token), label: describeDevice(userAgent) },
    }),
  ]);
  (await cookies()).set(deviceCookieName(userId), token, {
    httpOnly: true,
    secure: USE_SECURE_COOKIES,
    sameSite: 'lax',
    path: '/',
    maxAge: trustedDays(role) * 24 * 60 * 60,
  });
}

/** Esquece um dispositivo do usuário, ou todos quando `deviceId` não vem. */
export async function forgetDevices(userId: string, deviceId?: string) {
  try {
    await prisma.userTrustedDevice.deleteMany({ where: { userId, id: deviceId } });
  } catch (error) {
    if (errorCode(error) !== 'P2021') throw error;
  }
}

export async function listDevices(userId: string, role: string) {
  const [devices, current] = await Promise.all([
    prisma.userTrustedDevice.findMany({
      where: { userId, createdAt: { gt: trustedSince(role) } },
      orderBy: { lastUsedAt: 'desc' },
    }),
    currentDeviceHash(userId),
  ]);
  return devices.map((device) => ({
    id: device.id,
    label: device.label,
    lastUsedAt: device.lastUsedAt.toISOString(),
    expiresAt: new Date(device.createdAt.getTime() + trustedDays(role) * DAY_MS).toISOString(),
    current: device.tokenHash === current,
  }));
}

export const countRecoveryCodes = (userId: string) =>
  prisma.userRecoveryCode.count({ where: { userId, usedAt: null } });
