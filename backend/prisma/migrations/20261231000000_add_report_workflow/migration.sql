-- AlterTable
ALTER TABLE "reports" ADD COLUMN "escalated_at" TIMESTAMP(3);
ALTER TABLE "reports" ADD COLUMN "completion_photo" TEXT;

-- AlterTable
ALTER TABLE "report_status_history" ADD COLUMN "action" VARCHAR(30);
ALTER TABLE "report_status_history" ADD COLUMN "photo_hash" CHAR(64);
