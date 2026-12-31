-- CreateTable
CREATE TABLE "UserTwoFactor" (
    "userId" TEXT NOT NULL,
    "secretEncrypted" TEXT NOT NULL,
    "enabledAt" TIMESTAMP(3),
    "lastUsedStep" INTEGER,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserTwoFactor_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "UserRecoveryCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "UserRecoveryCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserTrustedDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserTrustedDevice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserRecoveryCode_userId_codeHash_key" ON "UserRecoveryCode"("userId", "codeHash");

-- CreateIndex
CREATE UNIQUE INDEX "UserTrustedDevice_tokenHash_key" ON "UserTrustedDevice"("tokenHash");

-- CreateIndex
CREATE INDEX "UserTrustedDevice_userId_idx" ON "UserTrustedDevice"("userId");

-- AddForeignKey
ALTER TABLE "UserTwoFactor" ADD CONSTRAINT "UserTwoFactor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRecoveryCode" ADD CONSTRAINT "UserRecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserTwoFactor"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserTrustedDevice" ADD CONSTRAINT "UserTrustedDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserTwoFactor"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- Exigência para administradores: começa 30 dias depois desta migration (período de adaptação).
-- Muda ou desliga em Configurações > Segurança.
INSERT INTO "SystemConfig" ("id", "key", "value", "category", "updatedAt")
VALUES (
    gen_random_uuid()::text,
    'security_2fa_admin_required_from',
    to_char((now() AT TIME ZONE 'America/Sao_Paulo') + interval '30 days', 'YYYY-MM-DD') || 'T00:00:00-03:00',
    'security',
    now()
)
ON CONFLICT ("key") DO NOTHING;
