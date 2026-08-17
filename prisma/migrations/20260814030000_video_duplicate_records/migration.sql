DROP INDEX IF EXISTS "video_sources_sha256_key";
CREATE INDEX "video_sources_sha256_idx" ON "video_sources"("sha256");
