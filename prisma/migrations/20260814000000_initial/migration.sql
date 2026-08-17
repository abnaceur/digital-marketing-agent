-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "ResearchStatus" AS ENUM ('DISCOVERED', 'VERIFIED', 'REJECTED', 'USED');

-- CreateEnum
CREATE TYPE "ContentType" AS ENUM ('TEXT', 'IMAGE', 'CAROUSEL', 'VIDEO_SHORT', 'VIDEO_LONG');

-- CreateEnum
CREATE TYPE "ContentPillar" AS ENUM ('AI_EDUCATION', 'BUILDERS', 'LEARNING', '1122', 'TECHNOLOGY', 'QUESTIONS', 'COMMUNITY', 'BEHIND_THE_SCENES');

-- CreateEnum
CREATE TYPE "SourceType" AS ENUM ('RESEARCH', 'VIDEO', 'IMAGE', 'ORIGINAL', 'EVENT', 'CAMPAIGN');

-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('IDEA', 'RESEARCHING', 'DRAFT', 'MEDIA_GENERATING', 'REVIEW', 'APPROVED', 'POSTIZ_PENDING', 'POSTIZ_SUBMITTED', 'SCHEDULED', 'PUBLISHED', 'REJECTED', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'YOUTUBE', 'X', 'TIKTOK', 'THREADS');

-- CreateEnum
CREATE TYPE "VariantFormat" AS ENUM ('TEXT', 'IMAGE', 'CAROUSEL', 'SHORT_VIDEO', 'LONG_VIDEO');

-- CreateEnum
CREATE TYPE "VideoSourceStatus" AS ENUM ('DISCOVERED', 'VALIDATING', 'TRANSCRIBING', 'ANALYSING', 'READY', 'DUPLICATE', 'REJECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "VideoClipStatus" AS ENUM ('CANDIDATE', 'SELECTED', 'RENDERED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('PENDING', 'SUBMITTED', 'SCHEDULED', 'PUBLISHED', 'FAILED');

-- CreateEnum
CREATE TYPE "ApprovalMode" AS ENUM ('MANUAL', 'HYBRID', 'AUTONOMOUS');

-- CreateEnum
CREATE TYPE "AgentRunType" AS ENUM ('RESEARCH', 'TREND_ANALYSIS', 'STRATEGY', 'COPYWRITING', 'VIDEO_ANALYSIS', 'IMAGE_GENERATION', 'EDITORIAL', 'FACT_CHECK', 'PERFORMANCE_ANALYSIS');

-- CreateEnum
CREATE TYPE "InsightType" AS ENUM ('TOPIC', 'FORMAT', 'PLATFORM', 'TIMING', 'HOOK', 'CAMPAIGN');

-- CreateTable
CREATE TABLE "research_items" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "sourceDomain" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "retrievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "summary" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "sourceQualityScore" INTEGER NOT NULL,
    "relevanceScore" INTEGER NOT NULL,
    "status" "ResearchStatus" NOT NULL DEFAULT 'DISCOVERED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "research_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trends" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "relevanceTo1122" INTEGER NOT NULL,
    "originalityOpportunity" INTEGER NOT NULL,
    "educationalValue" INTEGER NOT NULL,
    "freshness" INTEGER NOT NULL,
    "audienceInterest" INTEGER NOT NULL,
    "saturation" INTEGER NOT NULL,
    "totalScore" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "trends_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content" (
    "id" UUID NOT NULL,
    "title" TEXT,
    "contentType" "ContentType" NOT NULL,
    "pillar" "ContentPillar" NOT NULL,
    "objective" TEXT NOT NULL,
    "sourceType" "SourceType" NOT NULL,
    "sourceReference" TEXT,
    "coreIdea" TEXT NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'IDEA',
    "humanVoiceScore" INTEGER,
    "originalityScore" INTEGER,
    "brandScore" INTEGER,
    "factConfidence" INTEGER,
    "editorialScore" INTEGER,
    "riskLevel" TEXT NOT NULL DEFAULT 'LOW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "content_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_variants" (
    "id" UUID NOT NULL,
    "contentId" UUID NOT NULL,
    "platform" "Platform" NOT NULL,
    "format" "VariantFormat" NOT NULL,
    "title" TEXT,
    "caption" TEXT,
    "description" TEXT,
    "hashtags" TEXT[],
    "callToAction" TEXT,
    "mediaAssetIds" TEXT[],
    "scheduledAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "content_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_revisions" (
    "id" UUID NOT NULL,
    "contentId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "reason" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_claims" (
    "id" UUID NOT NULL,
    "contentId" UUID NOT NULL,
    "claim" TEXT NOT NULL,
    "confidence" INTEGER NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "content_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" INTEGER,
    "sourceAssetId" UUID,
    "isOriginal" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_sources" (
    "id" UUID NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "originalPath" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "status" "VideoSourceStatus" NOT NULL DEFAULT 'DISCOVERED',
    "durationMs" INTEGER,
    "width" INTEGER,
    "height" INTEGER,
    "language" TEXT,
    "summary" TEXT,
    "metadata" JSONB,
    "sidecar" JSONB,
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "video_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_clips" (
    "id" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "startMs" INTEGER NOT NULL,
    "endMs" INTEGER NOT NULL,
    "transcript" TEXT NOT NULL,
    "hook" TEXT NOT NULL,
    "hookScore" INTEGER NOT NULL,
    "independenceScore" INTEGER NOT NULL,
    "clarityScore" INTEGER NOT NULL,
    "educationalScore" INTEGER NOT NULL,
    "relevanceScore" INTEGER NOT NULL,
    "originalityScore" INTEGER NOT NULL,
    "qualityScore" INTEGER NOT NULL,
    "totalScore" INTEGER NOT NULL,
    "status" "VideoClipStatus" NOT NULL DEFAULT 'CANDIDATE',
    "derivativePath" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "video_clips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "audience" TEXT[],
    "callToAction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_plans" (
    "id" UUID NOT NULL,
    "planDate" DATE NOT NULL,
    "target" INTEGER NOT NULL DEFAULT 3,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "campaignId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "daily_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_plan_slots" (
    "id" UUID NOT NULL,
    "dailyPlanId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "purpose" TEXT NOT NULL,
    "contentId" UUID,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "skipReason" TEXT,

    CONSTRAINT "daily_plan_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "editorial_reviews" (
    "id" UUID NOT NULL,
    "contentId" UUID NOT NULL,
    "meaningfulness" INTEGER NOT NULL,
    "humanVoice" INTEGER NOT NULL,
    "originality" INTEGER NOT NULL,
    "brandAlignment" INTEGER NOT NULL,
    "factualConfidence" INTEGER NOT NULL,
    "clarity" INTEGER NOT NULL,
    "platformFit" INTEGER NOT NULL,
    "totalScore" INTEGER NOT NULL,
    "decision" TEXT NOT NULL,
    "reviewer" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "editorial_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "editorial_feedback" (
    "id" UUID NOT NULL,
    "reviewId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "editorial_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "postiz_publications" (
    "id" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "postizPostId" TEXT,
    "postizIntegrationId" TEXT,
    "platform" "Platform" NOT NULL,
    "status" "PublicationStatus" NOT NULL DEFAULT 'PENDING',
    "scheduledAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "requestSnapshot" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "postiz_publications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metric_snapshots" (
    "id" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rawData" JSONB NOT NULL,
    "impressions" INTEGER,
    "reach" INTEGER,
    "views" INTEGER,
    "likes" INTEGER,
    "comments" INTEGER,
    "shares" INTEGER,
    "saves" INTEGER,
    "watchTimeMs" INTEGER,
    "completionRate" DOUBLE PRECISION,
    "clicks" INTEGER,
    "followers" INTEGER,

    CONSTRAINT "metric_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketing_insights" (
    "id" UUID NOT NULL,
    "type" "InsightType" NOT NULL,
    "statement" TEXT NOT NULL,
    "confidence" INTEGER NOT NULL,
    "sampleSize" INTEGER NOT NULL,
    "validFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" TIMESTAMP(3),
    "evidence" JSONB,

    CONSTRAINT "marketing_insights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_runs" (
    "id" UUID NOT NULL,
    "type" "AgentRunType" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL,
    "inputReference" TEXT,
    "outputReference" TEXT,
    "error" TEXT,
    "metadata" JSONB,

    CONSTRAINT "agent_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_ContentClaimToResearchItem" (
    "A" UUID NOT NULL,
    "B" UUID NOT NULL,

    CONSTRAINT "_ContentClaimToResearchItem_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "research_items_url_key" ON "research_items"("url");

-- CreateIndex
CREATE INDEX "research_items_status_retrievedAt_idx" ON "research_items"("status", "retrievedAt");

-- CreateIndex
CREATE INDEX "trends_totalScore_createdAt_idx" ON "trends"("totalScore", "createdAt");

-- CreateIndex
CREATE INDEX "content_status_createdAt_idx" ON "content"("status", "createdAt");

-- CreateIndex
CREATE INDEX "content_pillar_createdAt_idx" ON "content"("pillar", "createdAt");

-- CreateIndex
CREATE INDEX "content_variants_contentId_platform_idx" ON "content_variants"("contentId", "platform");

-- CreateIndex
CREATE UNIQUE INDEX "content_revisions_contentId_revision_key" ON "content_revisions"("contentId", "revision");

-- CreateIndex
CREATE INDEX "content_claims_contentId_idx" ON "content_claims"("contentId");

-- CreateIndex
CREATE INDEX "media_assets_sourceAssetId_idx" ON "media_assets"("sourceAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_sha256_path_key" ON "media_assets"("sha256", "path");

-- CreateIndex
CREATE UNIQUE INDEX "video_sources_originalPath_key" ON "video_sources"("originalPath");

-- CreateIndex
CREATE UNIQUE INDEX "video_sources_sha256_key" ON "video_sources"("sha256");

-- CreateIndex
CREATE INDEX "video_sources_status_discoveredAt_idx" ON "video_sources"("status", "discoveredAt");

-- CreateIndex
CREATE INDEX "video_clips_sourceId_totalScore_idx" ON "video_clips"("sourceId", "totalScore");

-- CreateIndex
CREATE INDEX "campaigns_status_startsAt_endsAt_idx" ON "campaigns"("status", "startsAt", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "daily_plans_planDate_key" ON "daily_plans"("planDate");

-- CreateIndex
CREATE UNIQUE INDEX "daily_plan_slots_dailyPlanId_position_key" ON "daily_plan_slots"("dailyPlanId", "position");

-- CreateIndex
CREATE INDEX "editorial_reviews_contentId_createdAt_idx" ON "editorial_reviews"("contentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "postiz_publications_idempotencyKey_key" ON "postiz_publications"("idempotencyKey");

-- CreateIndex
CREATE INDEX "postiz_publications_status_lastSyncAt_idx" ON "postiz_publications"("status", "lastSyncAt");

-- CreateIndex
CREATE INDEX "metric_snapshots_publicationId_capturedAt_idx" ON "metric_snapshots"("publicationId", "capturedAt");

-- CreateIndex
CREATE INDEX "marketing_insights_type_validFrom_idx" ON "marketing_insights"("type", "validFrom");

-- CreateIndex
CREATE INDEX "agent_runs_type_startedAt_idx" ON "agent_runs"("type", "startedAt");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_createdAt_idx" ON "audit_logs"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "settings_key_key" ON "settings"("key");

-- CreateIndex
CREATE INDEX "_ContentClaimToResearchItem_B_index" ON "_ContentClaimToResearchItem"("B");

-- AddForeignKey
ALTER TABLE "content_variants" ADD CONSTRAINT "content_variants_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "content"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_revisions" ADD CONSTRAINT "content_revisions_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "content"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_claims" ADD CONSTRAINT "content_claims_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "content"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_clips" ADD CONSTRAINT "video_clips_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "video_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_plans" ADD CONSTRAINT "daily_plans_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_plan_slots" ADD CONSTRAINT "daily_plan_slots_dailyPlanId_fkey" FOREIGN KEY ("dailyPlanId") REFERENCES "daily_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_plan_slots" ADD CONSTRAINT "daily_plan_slots_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "content"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editorial_reviews" ADD CONSTRAINT "editorial_reviews_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "content"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editorial_feedback" ADD CONSTRAINT "editorial_feedback_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "editorial_reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "postiz_publications" ADD CONSTRAINT "postiz_publications_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "content_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_snapshots" ADD CONSTRAINT "metric_snapshots_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "postiz_publications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ContentClaimToResearchItem" ADD CONSTRAINT "_ContentClaimToResearchItem_A_fkey" FOREIGN KEY ("A") REFERENCES "content_claims"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ContentClaimToResearchItem" ADD CONSTRAINT "_ContentClaimToResearchItem_B_fkey" FOREIGN KEY ("B") REFERENCES "research_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
