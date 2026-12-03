-- Removed cranes keep their history but are hidden everywhere.
ALTER TABLE "Crane" ADD COLUMN "archivedAt" TIMESTAMP(3);

-- English can be switched off; login history is deleted after some time.
ALTER TABLE "Settings" ADD COLUMN "englishEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Settings" ADD COLUMN "loginHistoryDays" INTEGER NOT NULL DEFAULT 180;

-- Where a login came from (country/city from Cloudflare).
ALTER TABLE "LoginEvent" ADD COLUMN "place" TEXT;

-- Texts changed by the office.
CREATE TABLE "TextOverride" (
    "lang" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TextOverride_pkey" PRIMARY KEY ("lang","key")
);
