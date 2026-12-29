-- AlterTable
ALTER TABLE "incident_reports" ADD COLUMN     "notificationRequired" BOOLEAN,
ADD COLUMN     "suDebriefAt" TIMESTAMP(3),
ADD COLUMN     "suDebriefById" TEXT,
ADD COLUMN     "suDebriefNotes" TEXT,
ADD COLUMN     "suDebriefSupport" TEXT;

-- CreateTable
CREATE TABLE "restraint_forms" (
    "id" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "recordedById" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "locations" TEXT[],
    "locationOther" TEXT,
    "reasons" TEXT[],
    "reasonOther" TEXT,
    "deEscalationUsed" BOOLEAN NOT NULL,
    "deEscalationDetails" TEXT,
    "weaponsInvolved" BOOLEAN NOT NULL,
    "weaponTypes" TEXT[],
    "weaponOther" TEXT,
    "riskLevel" TEXT NOT NULL,
    "forceLevel" TEXT NOT NULL,
    "feelings" TEXT,
    "techniques" TEXT[],
    "otherPeople" TEXT,
    "staffInjuries" TEXT,
    "personInjuries" TEXT,
    "statement" TEXT NOT NULL,
    "primaryRole" TEXT,
    "details" TEXT,
    "signature" TEXT NOT NULL,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "signOffComments" TEXT,
    "signedOffById" TEXT,
    "signedOffAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "restraint_forms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spot_checks" (
    "id" TEXT NOT NULL,
    "serviceUserId" TEXT NOT NULL,
    "visitDate" DATE NOT NULL,
    "arrivalTime" TEXT NOT NULL,
    "departureTime" TEXT NOT NULL,
    "careStaffOther" TEXT,
    "summary" JSONB NOT NULL,
    "assessment" JSONB NOT NULL,
    "comments" TEXT,
    "actions" TEXT,
    "supervisorSignature" TEXT NOT NULL,
    "staffSignature" TEXT,
    "personSignature" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "spot_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "statutory_notifications" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "otherType" TEXT,
    "status" TEXT NOT NULL DEFAULT 'TO_SEND',
    "incidentId" TEXT,
    "serviceUserId" TEXT,
    "sentOn" DATE,
    "reference" TEXT,
    "details" TEXT,
    "outcome" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "statutory_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_reviews" (
    "id" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "content" JSONB NOT NULL DEFAULT '{}',
    "updatedById" TEXT NOT NULL,
    "completedById" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "incident_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_IncidentDebriefedStaff" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_IncidentDebriefedStaff_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_RestraintOtherStaff" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_RestraintOtherStaff_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_SpotCheckStaff" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_SpotCheckStaff_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "restraint_forms_incidentId_idx" ON "restraint_forms"("incidentId");

-- CreateIndex
CREATE INDEX "restraint_forms_occurredAt_idx" ON "restraint_forms"("occurredAt");

-- CreateIndex
CREATE INDEX "spot_checks_serviceUserId_visitDate_idx" ON "spot_checks"("serviceUserId", "visitDate");

-- CreateIndex
CREATE INDEX "statutory_notifications_incidentId_idx" ON "statutory_notifications"("incidentId");

-- CreateIndex
CREATE INDEX "statutory_notifications_status_type_idx" ON "statutory_notifications"("status", "type");

-- CreateIndex
CREATE UNIQUE INDEX "incident_reviews_incidentId_type_key" ON "incident_reviews"("incidentId", "type");

-- CreateIndex
CREATE INDEX "_IncidentDebriefedStaff_B_index" ON "_IncidentDebriefedStaff"("B");

-- CreateIndex
CREATE INDEX "_RestraintOtherStaff_B_index" ON "_RestraintOtherStaff"("B");

-- CreateIndex
CREATE INDEX "_SpotCheckStaff_B_index" ON "_SpotCheckStaff"("B");

-- AddForeignKey
ALTER TABLE "incident_reports" ADD CONSTRAINT "incident_reports_suDebriefById_fkey" FOREIGN KEY ("suDebriefById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restraint_forms" ADD CONSTRAINT "restraint_forms_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incident_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restraint_forms" ADD CONSTRAINT "restraint_forms_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restraint_forms" ADD CONSTRAINT "restraint_forms_signedOffById_fkey" FOREIGN KEY ("signedOffById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spot_checks" ADD CONSTRAINT "spot_checks_serviceUserId_fkey" FOREIGN KEY ("serviceUserId") REFERENCES "service_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spot_checks" ADD CONSTRAINT "spot_checks_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spot_checks" ADD CONSTRAINT "spot_checks_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statutory_notifications" ADD CONSTRAINT "statutory_notifications_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incident_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statutory_notifications" ADD CONSTRAINT "statutory_notifications_serviceUserId_fkey" FOREIGN KEY ("serviceUserId") REFERENCES "service_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statutory_notifications" ADD CONSTRAINT "statutory_notifications_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statutory_notifications" ADD CONSTRAINT "statutory_notifications_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_reviews" ADD CONSTRAINT "incident_reviews_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incident_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_reviews" ADD CONSTRAINT "incident_reviews_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_reviews" ADD CONSTRAINT "incident_reviews_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_IncidentDebriefedStaff" ADD CONSTRAINT "_IncidentDebriefedStaff_A_fkey" FOREIGN KEY ("A") REFERENCES "incident_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_IncidentDebriefedStaff" ADD CONSTRAINT "_IncidentDebriefedStaff_B_fkey" FOREIGN KEY ("B") REFERENCES "staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_RestraintOtherStaff" ADD CONSTRAINT "_RestraintOtherStaff_A_fkey" FOREIGN KEY ("A") REFERENCES "restraint_forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_RestraintOtherStaff" ADD CONSTRAINT "_RestraintOtherStaff_B_fkey" FOREIGN KEY ("B") REFERENCES "staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SpotCheckStaff" ADD CONSTRAINT "_SpotCheckStaff_A_fkey" FOREIGN KEY ("A") REFERENCES "spot_checks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SpotCheckStaff" ADD CONSTRAINT "_SpotCheckStaff_B_fkey" FOREIGN KEY ("B") REFERENCES "staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

