import type { Prisma } from '@/lib/generated/prisma';
import { isEvolutionConfigured } from '@/lib/evolution';
import prisma from '@/lib/prisma';
import { homePageFor, isPreOrdersView, parseAlerts, type ProfileDTO, type Theme } from './rules';

/** Tabela (P2021) ou coluna (P2022) ainda não criada neste banco: o código foi publicado antes da migration. */
export const isMissingTable = (error: unknown) => ['P2021', 'P2022'].includes((error as { code?: string } | null)?.code ?? '');

async function orIfMissing<T>(task: Promise<T>, fallback: T): Promise<T> {
  try {
    return await task;
  } catch (error) {
    if (isMissingTable(error)) return fallback;
    throw error;
  }
}

export async function loadProfile(userId: string, role: string): Promise<ProfileDTO | null> {
  const [user, profile, emailSwitch] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } }),
    orIfMissing(prisma.userProfile.findUnique({ where: { userId } }), undefined),
    prisma.systemConfig.findUnique({ where: { key: 'email_enabled' }, select: { value: true } }),
  ]);
  if (!user) return null;
  return {
    available: profile !== undefined,
    displayName: profile?.displayName ?? '',
    phone: profile?.phone ?? '',
    jobTitle: profile?.jobTitle ?? '',
    homePage: homePageFor(role, profile?.homePage),
    theme: profile?.themeMode && profile.themeAccent ? ({ mode: profile.themeMode, accent: profile.themeAccent } as Theme) : null,
    preOrdersView: isPreOrdersView(profile?.preOrdersView) ? profile.preOrdersView : null,
    alerts: parseAlerts(profile?.alerts),
    lastLoginAt: profile?.lastLoginAt?.toISOString() ?? null,
    memberSince: user.createdAt.toISOString(),
    channels: { whatsapp: isEvolutionConfigured(), email: emailSwitch?.value === 'true' },
  };
}

export function saveProfile(userId: string, data: Omit<Prisma.UserProfileUncheckedCreateInput, 'userId'>) {
  return prisma.userProfile.upsert({ where: { userId }, update: data, create: { userId, ...data } });
}

/** O que vai na sessão: nome de tratamento e página inicial. */
export async function sessionProfile(userId: string): Promise<{ displayName: string | null; homePage: string | null }> {
  const profile = await orIfMissing(
    prisma.userProfile.findUnique({ where: { userId }, select: { displayName: true, homePage: true } }),
    null
  );
  return { displayName: profile?.displayName ?? null, homePage: profile?.homePage ?? null };
}

/** Celular e função de vários usuários, para a tela Usuários. */
export async function contactsOf(userIds: string[]) {
  const rows = await orIfMissing(
    prisma.userProfile.findMany({ where: { userId: { in: userIds } }, select: { userId: true, phone: true, jobTitle: true } }),
    []
  );
  return new Map(rows.map(({ userId, ...contact }) => [userId, contact]));
}

/** Troca o nome completo do entregador pelo nome de tratamento: é o que o cliente vê no rastreio. */
export async function withDisplayName<T extends { id: string; name: string }>(person: T | null): Promise<T | null> {
  if (!person) return null;
  const { displayName } = await sessionProfile(person.id);
  return displayName ? { ...person, name: displayName } : person;
}
