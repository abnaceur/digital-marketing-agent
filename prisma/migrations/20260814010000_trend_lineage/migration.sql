-- Preserve idempotency and research lineage for ranked trends.
ALTER TABLE "trends"
  ADD COLUMN "fingerprint" TEXT,
  ADD COLUMN "angle" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "researchItemIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "trends" SET "fingerprint" = "id"::TEXT WHERE "fingerprint" IS NULL;

ALTER TABLE "trends" ALTER COLUMN "fingerprint" SET NOT NULL;
CREATE UNIQUE INDEX "trends_fingerprint_key" ON "trends"("fingerprint");
