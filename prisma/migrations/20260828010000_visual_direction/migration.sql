ALTER TABLE "content_variants"
  ADD COLUMN "visualDirection" JSONB,
  ADD COLUMN "visualDecision" TEXT,
  ADD COLUMN "visualDecisionRationale" TEXT,
  ADD COLUMN "visualQualityScore" INTEGER,
  ADD COLUMN "visualBrandScore" INTEGER,
  ADD COLUMN "visualDiversityScore" INTEGER,
  ADD COLUMN "realMediaAvailable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "generatedMediaStatus" TEXT;

ALTER TABLE "content_variants"
  ADD CONSTRAINT "content_variants_visualDecision_check"
  CHECK ("visualDecision" IS NULL OR "visualDecision" IN ('KEEP', 'REFINE', 'REPLACE'));

ALTER TABLE "content_variants"
  ADD CONSTRAINT "content_variants_visualQualityScore_check"
  CHECK ("visualQualityScore" IS NULL OR "visualQualityScore" BETWEEN 0 AND 100),
  ADD CONSTRAINT "content_variants_visualBrandScore_check"
  CHECK ("visualBrandScore" IS NULL OR "visualBrandScore" BETWEEN 0 AND 100),
  ADD CONSTRAINT "content_variants_visualDiversityScore_check"
  CHECK ("visualDiversityScore" IS NULL OR "visualDiversityScore" BETWEEN 0 AND 100);
