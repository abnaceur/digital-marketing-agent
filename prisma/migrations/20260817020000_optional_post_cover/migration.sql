CREATE TYPE "CoverMode" AS ENUM ('NONE', 'GENERATED');

ALTER TABLE "content" ADD COLUMN "coverMode" "CoverMode";
