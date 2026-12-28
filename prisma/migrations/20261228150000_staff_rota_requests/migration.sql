-- CreateEnum
CREATE TYPE "RotaRequestType" AS ENUM ('AVAILABLE', 'PREFERRED', 'UNAVAILABLE', 'ANNUAL_LEAVE', 'SICKNESS', 'OTHER_ABSENCE', 'SWAP');

-- CreateEnum
CREATE TYPE "RotaRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED', 'CANCELLED');

-- CreateTable
CREATE TABLE "staffing_requirements" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "shiftTypeId" TEXT NOT NULL,
    "minStaff" INTEGER NOT NULL,

    CONSTRAINT "staffing_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rota_requests" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "type" "RotaRequestType" NOT NULL,
    "status" "RotaRequestStatus" NOT NULL DEFAULT 'PENDING',
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "shiftTypeId" TEXT,
    "shiftId" TEXT,
    "withStaffId" TEXT,
    "returnShiftId" TEXT,
    "notes" TEXT,
    "decisionNote" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rota_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staffing_requirements_serviceId_shiftTypeId_key" ON "staffing_requirements"("serviceId", "shiftTypeId");

-- CreateIndex
CREATE INDEX "rota_requests_staffId_startDate_idx" ON "rota_requests"("staffId", "startDate");

-- CreateIndex
CREATE INDEX "rota_requests_status_type_idx" ON "rota_requests"("status", "type");

-- CreateIndex
CREATE INDEX "rota_requests_withStaffId_idx" ON "rota_requests"("withStaffId");

-- CreateIndex
CREATE INDEX "rota_requests_shiftId_idx" ON "rota_requests"("shiftId");

-- CreateIndex
CREATE INDEX "rota_requests_returnShiftId_idx" ON "rota_requests"("returnShiftId");

-- CreateIndex
CREATE INDEX "notifications_userId_createdAt_idx" ON "notifications"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "staffing_requirements" ADD CONSTRAINT "staffing_requirements_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "care_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_requirements" ADD CONSTRAINT "staffing_requirements_shiftTypeId_fkey" FOREIGN KEY ("shiftTypeId") REFERENCES "rota_shift_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rota_requests" ADD CONSTRAINT "rota_requests_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rota_requests" ADD CONSTRAINT "rota_requests_shiftTypeId_fkey" FOREIGN KEY ("shiftTypeId") REFERENCES "rota_shift_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rota_requests" ADD CONSTRAINT "rota_requests_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "shifts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rota_requests" ADD CONSTRAINT "rota_requests_withStaffId_fkey" FOREIGN KEY ("withStaffId") REFERENCES "staff_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rota_requests" ADD CONSTRAINT "rota_requests_returnShiftId_fkey" FOREIGN KEY ("returnShiftId") REFERENCES "shifts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rota_requests" ADD CONSTRAINT "rota_requests_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

