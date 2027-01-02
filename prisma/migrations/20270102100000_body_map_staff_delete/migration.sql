-- Body map marks on incident reports and personal care notes
ALTER TABLE "incident_reports" ADD COLUMN "bodyMap" JSONB;
ALTER TABLE "daily_care_notes" ADD COLUMN "bodyMap" JSONB;

-- Deleted staff keep their row, so the records they completed still show their name
ALTER TABLE "users" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "staff_profiles" ADD COLUMN "deletedAt" TIMESTAMP(3);
