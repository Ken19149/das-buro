-- Customer number: a short, permanent number staff can quote and search for.
-- Existing users are numbered in sign-up order from 1001.
CREATE SEQUENCE "User_customerNumber_seq" START WITH 1001;
ALTER TABLE "User" ADD COLUMN "customerNumber" INTEGER;
UPDATE "User" u
SET "customerNumber" = n.num
FROM (
  SELECT id, 1000 + ROW_NUMBER() OVER (ORDER BY "createdAt", id) AS num
  FROM "User"
) n
WHERE u.id = n.id;
SELECT setval(
  '"User_customerNumber_seq"',
  GREATEST((SELECT MAX("customerNumber") FROM "User"), 1000)
);
ALTER TABLE "User" ALTER COLUMN "customerNumber" SET DEFAULT nextval('"User_customerNumber_seq"');
ALTER TABLE "User" ALTER COLUMN "customerNumber" SET NOT NULL;
ALTER SEQUENCE "User_customerNumber_seq" OWNED BY "User"."customerNumber";
CREATE UNIQUE INDEX "User_customerNumber_key" ON "User"("customerNumber");

-- Harbour office address, shown with phone and email.
ALTER TABLE "Settings" ADD COLUMN "contactAddress" TEXT;

-- The marina's real contact details (from holbækmarina.dk).
UPDATE "Settings"
SET "contactPhone" = '+45 59 43 88 77',
    "contactEmail" = 'kontor@holbækmarina.dk',
    "contactAddress" = 'Holbæk Marina Dragerup Vig, Strandmøllevej 249, 4300 Holbæk';
