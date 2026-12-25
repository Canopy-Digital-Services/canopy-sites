-- CreateTable
CREATE TABLE "site_staging" (
    "siteId" TEXT NOT NULL,
    "branch" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "buildId" TEXT NOT NULL,
    "buildStatus" "BuildStatus" NOT NULL DEFAULT 'QUEUED',
    "buildCommit" TEXT,
    "buildError" TEXT,
    "buildLog" TEXT,
    "buildRequestedAt" TIMESTAMP(3) NOT NULL,
    "buildFinishedAt" TIMESTAMP(3),
    "shownBuildId" TEXT,
    "shownCommit" TEXT,
    "shownAt" TIMESTAMP(3),

    CONSTRAINT "site_staging_pkey" PRIMARY KEY ("siteId")
);

-- CreateIndex
CREATE UNIQUE INDEX "site_staging_token_key" ON "site_staging"("token");

-- AddForeignKey
ALTER TABLE "site_staging" ADD CONSTRAINT "site_staging_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
