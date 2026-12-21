BEGIN;

ALTER TABLE "Property"
  ALTER COLUMN "hasGarden" DROP DEFAULT,
  ALTER COLUMN "hasGarden" DROP NOT NULL,
  ALTER COLUMN "hasPool" DROP DEFAULT,
  ALTER COLUMN "hasPool" DROP NOT NULL;

-- The previous publication form did not collect negative answers for these fields.
UPDATE "Property"
SET
  "hasGarden" = NULLIF("hasGarden", false),
  "hasPool" = NULLIF("hasPool", false)
WHERE "hasGarden" IS FALSE OR "hasPool" IS FALSE;

COMMIT;
