-- Yearly membership fee
ALTER TABLE "Membership" ADD COLUMN "paidYear" INTEGER;
ALTER TABLE "Settings" ADD COLUMN "membershipFeeCheck" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "membershipFeeDueMonth" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN "membershipFeeDueDay" INTEGER NOT NULL DEFAULT 1;

-- Memberships active today count as paid for this year, so nobody loses
-- member prices the moment this is deployed. Next year must be registered.
UPDATE "Membership" SET "paidYear" = EXTRACT(YEAR FROM CURRENT_DATE)::int
WHERE "status" = 'ACTIVE';
