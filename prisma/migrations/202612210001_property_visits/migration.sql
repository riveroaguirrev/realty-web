CREATE TABLE "PropertyVisit" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "advisorId" TEXT,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "visitorName" VARCHAR(100),
    "notes" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PropertyVisit_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PropertyVisit_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PropertyVisit_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Advisor"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PropertyVisit_advisorId_fkey" FOREIGN KEY ("advisorId") REFERENCES "Advisor"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PropertyVisit_propertyId_startsAt_key" ON "PropertyVisit"("propertyId", "startsAt");
CREATE UNIQUE INDEX "PropertyVisit_advisorId_startsAt_key" ON "PropertyVisit"("advisorId", "startsAt");
CREATE INDEX "PropertyVisit_createdById_startsAt_idx" ON "PropertyVisit"("createdById", "startsAt");

ALTER TABLE "PropertyVisit" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "PropertyVisit" FROM anon, authenticated;
