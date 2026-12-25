-- CreateEnum
CREATE TYPE "StagingRequestKind" AS ENUM ('APPROVAL', 'CHANGE');

-- AlterTable
ALTER TABLE "help_requests" ADD COLUMN     "pagePath" TEXT,
ADD COLUMN     "stagedCommit" TEXT,
ADD COLUMN     "stagingKind" "StagingRequestKind";
