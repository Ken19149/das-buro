-- Half membership fee doesn't exist in practice: one allowance for everyone.
ALTER TABLE "Membership" DROP COLUMN "portFee";
DROP TYPE "PortFee";
ALTER TABLE "Settings" RENAME COLUMN "freeLiftsFullPortFee" TO "freeLiftsPerYear";
ALTER TABLE "Settings" DROP COLUMN "freeLiftsHalfPortFee";

-- One upcoming booking per boat (can be turned off under prices and rules).
ALTER TABLE "Settings" ADD COLUMN "oneBookingPerBoat" BOOLEAN NOT NULL DEFAULT true;

-- The marina's weight choices. Only replaces the old default, never own choices.
ALTER TABLE "Settings" ALTER COLUMN "weightOptionsKg" SET DEFAULT ARRAY[3000, 6000, 8000, 15000, 25000, 35000]::INTEGER[];
UPDATE "Settings" SET "weightOptionsKg" = ARRAY[3000, 6000, 8000, 15000, 25000, 35000]
WHERE "weightOptionsKg" = ARRAY[2000, 5000, 8000, 12000, 20000];

-- Boat make and model.
ALTER TABLE "Boat" ADD COLUMN "model" TEXT;

-- "I have paid this year's membership fee", for the office to check.
CREATE TABLE "FeeClaim" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "message" TEXT,
    "status" "ClaimStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "FeeClaim_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FeeClaim_status_idx" ON "FeeClaim"("status");
CREATE INDEX "FeeClaim_userId_year_idx" ON "FeeClaim"("userId", "year");
ALTER TABLE "FeeClaim" ADD CONSTRAINT "FeeClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeeClaim" ADD CONSTRAINT "FeeClaim_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
