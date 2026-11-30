-- Authenticator app (TOTP) for staff logins
CREATE TABLE "TwoFactor" (
    "userId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "secret" TEXT,
    "pendingSecret" TEXT,
    "enabledAt" TIMESTAMP(3),
    "lastStep" INTEGER,
    "recoveryCodes" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "TwoFactor_pkey" PRIMARY KEY ("userId")
);

ALTER TABLE "TwoFactor" ADD CONSTRAINT "TwoFactor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
