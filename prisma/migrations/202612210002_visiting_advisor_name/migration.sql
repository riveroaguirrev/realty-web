ALTER TABLE "PropertyVisit"
  ADD COLUMN "visitingAdvisorName" VARCHAR(100),
  ADD CONSTRAINT "PropertyVisit_single_visiting_advisor_check"
    CHECK ("advisorId" IS NULL OR "visitingAdvisorName" IS NULL);
