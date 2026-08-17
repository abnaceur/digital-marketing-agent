ALTER TABLE "content"
ALTER COLUMN "pillar" TYPE TEXT
USING "pillar"::text;

DROP TYPE "ContentPillar";
