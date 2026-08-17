CREATE TABLE "content_embeddings" (
  "id" UUID NOT NULL,
  "contentId" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "vector" DOUBLE PRECISION[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "content_embeddings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "content_embeddings_contentId_kind_model_key"
  ON "content_embeddings"("contentId", "kind", "model");
CREATE INDEX "content_embeddings_kind_createdAt_idx"
  ON "content_embeddings"("kind", "createdAt");
ALTER TABLE "content_embeddings"
  ADD CONSTRAINT "content_embeddings_contentId_fkey"
  FOREIGN KEY ("contentId") REFERENCES "content"("id") ON DELETE CASCADE ON UPDATE CASCADE;
