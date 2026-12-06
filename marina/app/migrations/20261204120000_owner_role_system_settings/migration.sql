-- System administrator: the only role that can change roles, API keys and
-- restore backups. Existing admins stay office admins; the server makes the
-- ADMIN_EMAILS accounts system administrators when it starts and none exists.
ALTER TYPE "Role" ADD VALUE 'OWNER';

-- API keys and sender address, set in the website (encrypted).
CREATE TABLE "SystemSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("key")
);
