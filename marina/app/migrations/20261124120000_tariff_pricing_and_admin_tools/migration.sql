-- Pricing per the marina's tariff sheet 2026, crane width limits, port fee on
-- memberships, recurring lifting seasons, account removal, booking
-- confirmation emails and per-day schedule notes.

-- CreateEnum
CREATE TYPE "PortFee" AS ENUM ('FULL', 'HALF');

-- AlterTable
ALTER TABLE "Block" ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "Boat" ADD COLUMN     "widthCm" INTEGER;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "confirmationSentAt" TIMESTAMP(3),
ADD COLUMN     "freeLift" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "noShowFeeOre" INTEGER;

-- Existing bookings were made before confirmation emails existed: don't send
-- them one now. Free member bookings so far count as free lifts.
UPDATE "Booking" SET "confirmationSentAt" = "createdAt";
UPDATE "Booking" SET "freeLift" = true WHERE "customerType" = 'MEMBER' AND "priceOre" = 0;

-- AlterTable
ALTER TABLE "Crane" ADD COLUMN     "maxBoatWidthCm" INTEGER,
ADD COLUMN     "nonResidentPriceOre" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "maxBoatLengthCm" DROP NOT NULL;

-- The marina's two cranes (website + tariff 2026): yellow < 8 t and max
-- 3.75 m wide, 2.000 kr. for non-residents; red < 20 t and max 4.65 m wide,
-- 3.000 kr. Length is not a limit.
UPDATE "Crane" SET "name" = 'Gul kran', "maxBoatWeightKg" = 8000, "maxBoatWidthCm" = 375,
  "maxBoatLengthCm" = NULL, "nonResidentPriceOre" = 200000 WHERE "size" = 'SMALL';
UPDATE "Crane" SET "name" = 'Rød kran', "maxBoatWeightKg" = 20000, "maxBoatWidthCm" = 465,
  "maxBoatLengthCm" = NULL, "nonResidentPriceOre" = 300000 WHERE "size" = 'BIG';

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "portFee" "PortFee" NOT NULL DEFAULT 'FULL';

-- Seasons become yearly lifting windows. The old rows were placeholders.
DELETE FROM "Season";
ALTER TABLE "Season" DROP COLUMN "endDate",
DROP COLUMN "startDate",
DROP COLUMN "type",
ADD COLUMN     "endDay" INTEGER NOT NULL,
ADD COLUMN     "endMonth" INTEGER NOT NULL,
ADD COLUMN     "startDay" INTEGER NOT NULL,
ADD COLUMN     "startMonth" INTEGER NOT NULL;
INSERT INTO "Season" ("id", "name", "startMonth", "startDay", "endMonth", "endDay") VALUES
  (gen_random_uuid()::text, 'Søsætning', 4, 1, 5, 31),
  (gen_random_uuid()::text, 'Optagning', 10, 1, 11, 30);

-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "freeLiftsFullPortFee" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "freeLiftsHalfPortFee" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "freeLiftsInOffSeason" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "noShowFeeOre" INTEGER NOT NULL DEFAULT 60000,
ADD COLUMN     "priceInfoDa" TEXT,
ADD COLUMN     "priceInfoEn" TEXT,
ADD COLUMN     "residentExtraLiftOre" INTEGER NOT NULL DEFAULT 60000;

UPDATE "Settings" SET
  "priceInfoDa" = 'Både over 20 tons eller bredere end 4,65 m kan ikke løftes med havnens kraner. Bådejeren skal selv bestille et eksternt kranfirma for egen regning. Hjemmehørende med fuld havneafgift kan få refunderet op til 2 × takst for ekstra løft om året ved fremvisning af betalt faktura.

Ved nedbrud, sygdom og lignende må bådejeren vente, til havnens personale vurderer, at kranerne kan køre igen. Brug af eksternt kranfirma er altid for bådejerens egen regning.

Bådejeren er selv ansvarlig for at anvise løftepunkter (log, lod, drev, skrue m.m.).',
  "priceInfoEn" = 'Boats over 20 tonnes or wider than 4.65 m cannot be lifted with the marina''s cranes. The owner must book an external crane company at their own expense. Residents paying the full port fee can be refunded up to 2 × the extra-lift price per year on presenting the paid invoice.

In case of breakdowns, illness and similar, owners must wait until the marina staff judge that the cranes can run again. Using an external crane company is always at the owner''s own expense.

The owner is responsible for showing the lifting points (log, depth sounder, drive, propeller etc.).'
WHERE "id" = 1;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- Replaced by Crane.nonResidentPriceOre and Settings.residentExtraLiftOre.
DROP TABLE "Price";
