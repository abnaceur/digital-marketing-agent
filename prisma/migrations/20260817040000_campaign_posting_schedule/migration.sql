ALTER TABLE "campaigns"
ADD COLUMN "postsPerDay" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN "postingTimes" TEXT[] NOT NULL DEFAULT ARRAY['09:00', '13:00', '18:00']::TEXT[];

ALTER TABLE "campaigns"
ADD CONSTRAINT "campaigns_posts_per_day_check"
CHECK ("postsPerDay" BETWEEN 1 AND 8),
ADD CONSTRAINT "campaigns_posting_times_count_check"
CHECK (cardinality("postingTimes") = "postsPerDay");
