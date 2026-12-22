-- AlterTable
ALTER TABLE "fields" ADD COLUMN     "retiredAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "forms" ADD COLUMN     "key" TEXT,
ADD COLUMN     "siteId" TEXT,
ADD COLUMN     "turnstile" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "type" DROP NOT NULL;

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "spamAt" TIMESTAMP(3),
ADD COLUMN     "spamReason" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "forms_siteId_key_key" ON "forms"("siteId", "key");

-- CreateIndex
CREATE INDEX "submissions_spamAt_idx" ON "submissions"("spamAt");

-- AddForeignKey
ALTER TABLE "forms" ADD CONSTRAINT "forms_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE SET NULL ON UPDATE CASCADE;

