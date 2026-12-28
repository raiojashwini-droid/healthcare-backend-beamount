-- AlterTable
ALTER TABLE "staff_profiles" ADD COLUMN     "contractedHours" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "care_services" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "care_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rota_shift_types" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "breakMinutes" INTEGER NOT NULL DEFAULT 0,
    "countsTowardHours" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rota_shift_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shifts" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "shiftTypeId" TEXT NOT NULL,
    "staffId" TEXT,
    "date" DATE NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "role" TEXT,
    "notes" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shifts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "care_services_name_key" ON "care_services"("name");

-- CreateIndex
CREATE UNIQUE INDEX "rota_shift_types_name_key" ON "rota_shift_types"("name");

-- CreateIndex
CREATE INDEX "shifts_serviceId_date_idx" ON "shifts"("serviceId", "date");

-- CreateIndex
CREATE INDEX "shifts_staffId_startsAt_idx" ON "shifts"("staffId", "startsAt");

-- CreateIndex
CREATE INDEX "shifts_shiftTypeId_idx" ON "shifts"("shiftTypeId");

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "care_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_shiftTypeId_fkey" FOREIGN KEY ("shiftTypeId") REFERENCES "rota_shift_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Managers can plan rotas. The seed keeps existing role permissions, so grant it here.
INSERT INTO "permissions" ("id", "key", "module", "description", "createdAt", "updatedAt")
VALUES (gen_random_uuid()::text, 'rota:manage', 'Staff Rota', 'Create, edit, and publish staff rotas', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("roleId", "permissionId", "createdAt")
SELECT r."id", p."id", CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."name" IN ('ADMIN', 'CARE_MANAGER') AND p."key" = 'rota:manage'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
