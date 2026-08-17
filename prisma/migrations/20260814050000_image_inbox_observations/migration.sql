CREATE TABLE "image_inbox_observations" (
  "id" UUID NOT NULL,
  "path" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "size" BIGINT NOT NULL,
  "mtimeMs" BIGINT NOT NULL,
  "stableScans" INTEGER NOT NULL DEFAULT 1,
  "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "image_inbox_observations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "image_inbox_observations_path_key" ON "image_inbox_observations"("path");
CREATE INDEX "image_inbox_observations_lastSeenAt_idx" ON "image_inbox_observations"("lastSeenAt");
