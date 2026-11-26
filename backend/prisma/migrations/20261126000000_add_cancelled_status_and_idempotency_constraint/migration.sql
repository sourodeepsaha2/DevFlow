-- AlterEnum
ALTER TYPE "JobStatus" ADD VALUE 'CANCELLED';

-- DropIndex
DROP INDEX "jobs_idempotencyKey_idx";

-- CreateIndex
CREATE UNIQUE INDEX "jobs_userId_idempotencyKey_key" ON "jobs"("userId", "idempotencyKey");

