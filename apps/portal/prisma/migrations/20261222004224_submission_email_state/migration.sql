-- CreateEnum
CREATE TYPE "SubmissionEmailStatus" AS ENUM ('PENDING', 'HELD', 'SENT', 'FAILED');

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "emailAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "emailDueAt" TIMESTAMP(3),
ADD COLUMN     "emailSentAt" TIMESTAMP(3),
ADD COLUMN     "emailStatus" "SubmissionEmailStatus",
ADD COLUMN     "emailTo" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "notify_addresses" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT,
    "expiresAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notify_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notify_addresses_tokenHash_key" ON "notify_addresses"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "notify_addresses_accountId_email_key" ON "notify_addresses"("accountId", "email");

-- CreateIndex
CREATE INDEX "submissions_emailDueAt_idx" ON "submissions"("emailDueAt");

-- AddForeignKey
ALTER TABLE "notify_addresses" ADD CONSTRAINT "notify_addresses_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
