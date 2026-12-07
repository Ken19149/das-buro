-- Holbæk Marina's starting configuration: no people, no bookings.
-- Loaded once by `marina.sh opsaet` into an empty database. Everything here can
-- be changed afterwards by the office (Priser og regler, Kraner, Ugeskema).
BEGIN;
-- Refuses to run twice.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Settings") THEN RAISE EXCEPTION 'already configured'; END IF;
END $$;

INSERT INTO "Settings" (id, "updatedAt", "englishEnabled", "contactPhone", "contactEmail", "contactAddress", "priceInfoDa") VALUES
  (1, now(), false, '+45 59 43 88 77', 'kontor@holbækmarina.dk',
   'Holbæk Marina Dragerup Vig, Strandmøllevej 249, 4300 Holbæk',
   'Både over 35 tons eller bredere end 4,65 m kan ikke løftes med havnens kraner. Bådejeren skal selv bestille et eksternt kranfirma for egen regning.

Ved nedbrud, sygdom og lignende må bådejeren vente, til havnens personale vurderer, at kranerne kan køre igen. Brug af eksternt kranfirma er altid for bådejerens egen regning.

Bådejeren er selv ansvarlig for at anvise løftepunkter (log, lod, drev, skrue m.m.).');

INSERT INTO "Season" (id, name, "startMonth", "startDay", "endMonth", "endDay") VALUES
  (gen_random_uuid()::text, 'Søsætning', 4, 1, 5, 31),
  (gen_random_uuid()::text, 'Optagning', 10, 1, 11, 30);

INSERT INTO "Crane" (id, name, "maxBoatWeightKg", "maxBoatWidthCm", "nonResidentPriceOre", "sortOrder") VALUES
  ('gul', 'Gul kran', 8000, 375, 200000, 1),
  ('roed', 'Rød kran', 35000, 465, 300000, 2);

INSERT INTO "ScheduleTemplate" (id, "craneId", weekday, period, "startMinutes", "endMinutes", "slotMinutes") VALUES
  (gen_random_uuid()::text, 'gul', 1, 'MORNING', 480, 720, 30),
  (gen_random_uuid()::text, 'gul', 1, 'AFTERNOON', 720, 960, 30),
  (gen_random_uuid()::text, 'gul', 2, 'MORNING', 480, 720, 30),
  (gen_random_uuid()::text, 'gul', 2, 'AFTERNOON', 720, 960, 30),
  (gen_random_uuid()::text, 'gul', 3, 'MORNING', 480, 720, 30),
  (gen_random_uuid()::text, 'gul', 3, 'AFTERNOON', 720, 960, 30),
  (gen_random_uuid()::text, 'gul', 4, 'MORNING', 480, 720, 30),
  (gen_random_uuid()::text, 'gul', 4, 'AFTERNOON', 720, 960, 30),
  (gen_random_uuid()::text, 'gul', 5, 'MORNING', 480, 720, 30),
  (gen_random_uuid()::text, 'gul', 5, 'AFTERNOON', 720, 960, 30),
  (gen_random_uuid()::text, 'gul', 6, 'MORNING', 480, 720, 30),
  (gen_random_uuid()::text, 'gul', 6, 'AFTERNOON', 720, 960, 30),
  (gen_random_uuid()::text, 'roed', 1, 'MORNING', 480, 720, 30),
  (gen_random_uuid()::text, 'roed', 1, 'AFTERNOON', 720, 960, 30),
  (gen_random_uuid()::text, 'roed', 2, 'MORNING', 480, 720, 30),
  (gen_random_uuid()::text, 'roed', 2, 'AFTERNOON', 720, 960, 30),
  (gen_random_uuid()::text, 'roed', 3, 'MORNING', 480, 720, 30),
  (gen_random_uuid()::text, 'roed', 3, 'AFTERNOON', 720, 960, 30),
  (gen_random_uuid()::text, 'roed', 4, 'MORNING', 480, 720, 30),
  (gen_random_uuid()::text, 'roed', 4, 'AFTERNOON', 720, 960, 30),
  (gen_random_uuid()::text, 'roed', 5, 'MORNING', 480, 720, 30),
  (gen_random_uuid()::text, 'roed', 5, 'AFTERNOON', 720, 960, 30),
  (gen_random_uuid()::text, 'roed', 6, 'MORNING', 480, 720, 30),
  (gen_random_uuid()::text, 'roed', 6, 'AFTERNOON', 720, 960, 30);
COMMIT;
