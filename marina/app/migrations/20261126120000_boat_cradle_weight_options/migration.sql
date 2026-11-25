-- Crane size was only a label: cranes are chosen by their limits.
ALTER TABLE "Crane" DROP COLUMN "size";
ALTER TABLE "Boat" DROP COLUMN "craneSizeOverride";
DROP TYPE "CraneSize";

-- Cradle (marina's or own), land plot number, free text for "other" type.
CREATE TYPE "CradleType" AS ENUM ('STANDARD', 'PRIVATE');
ALTER TABLE "Boat" ADD COLUMN "cradle" "CradleType",
                   ADD COLUMN "landPlotNumber" TEXT,
                   ADD COLUMN "typeOther" TEXT;

-- Weight choices in the boat form, editable by the office.
ALTER TABLE "Settings" ADD COLUMN "weightOptionsKg" INTEGER[] NOT NULL
  DEFAULT ARRAY[2000, 5000, 8000, 12000, 20000]::INTEGER[];
