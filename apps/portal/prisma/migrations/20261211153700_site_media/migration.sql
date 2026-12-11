-- CreateTable
CREATE TABLE "site_media" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "uploadedByUserId" TEXT,
    "sha256" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "format" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "path" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_media_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "site_media_siteId_createdAt_idx" ON "site_media"("siteId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "site_media_siteId_path_key" ON "site_media"("siteId", "path");

-- AddForeignKey
ALTER TABLE "site_media" ADD CONSTRAINT "site_media_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "site_media" ADD CONSTRAINT "site_media_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
