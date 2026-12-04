ALTER TABLE "InviteCode"
  ADD COLUMN "role" "AdvisorRole" NOT NULL DEFAULT 'AGENT',
  ADD COLUMN "signupUserId" TEXT;
CREATE UNIQUE INDEX "InviteCode_signupUserId_key" ON "InviteCode"("signupUserId");

ALTER TABLE "Advisor" ADD COLUMN "requiresOrganization" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "OrganizationPlan" (
  "tier" "OrganizationTier" NOT NULL,
  "maxAdvisors" INTEGER NOT NULL CHECK ("maxAdvisors" > 0),
  CONSTRAINT "OrganizationPlan_pkey" PRIMARY KEY ("tier")
);
INSERT INTO "OrganizationPlan" ("tier", "maxAdvisors")
VALUES ('FREE', 10), ('PREMIUM', 10), ('ENTERPRISE', 10);

ALTER TABLE "OrganizationPlan" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "OrganizationPlan" FROM anon, authenticated;
