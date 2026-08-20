ALTER TABLE "content"
ADD COLUMN "targetPlatforms" "Platform"[] NOT NULL
DEFAULT ARRAY['INSTAGRAM'::"Platform", 'LINKEDIN'::"Platform", 'X'::"Platform"];

UPDATE "content"
SET "targetPlatforms" = ARRAY[
  'INSTAGRAM'::"Platform",
  'LINKEDIN'::"Platform",
  'YOUTUBE'::"Platform",
  'TIKTOK'::"Platform"
]
WHERE "sourceType" = 'VIDEO';
