CREATE TABLE "postiz_media_uploads" (
  "id" UUID NOT NULL,
  "publicationId" UUID NOT NULL,
  "mediaAssetId" UUID NOT NULL,
  "postizMediaId" TEXT NOT NULL,
  "postizMediaPath" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "postiz_media_uploads_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "postiz_media_uploads_publicationId_mediaAssetId_key"
  ON "postiz_media_uploads"("publicationId", "mediaAssetId");

ALTER TABLE "postiz_media_uploads"
  ADD CONSTRAINT "postiz_media_uploads_publicationId_fkey"
  FOREIGN KEY ("publicationId") REFERENCES "postiz_publications"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "postiz_media_uploads"
  ADD CONSTRAINT "postiz_media_uploads_mediaAssetId_fkey"
  FOREIGN KEY ("mediaAssetId") REFERENCES "media_assets"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
