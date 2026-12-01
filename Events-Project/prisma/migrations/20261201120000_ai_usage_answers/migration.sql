-- AI usage counters and cached event answers (additive).
CREATE TABLE "AiUsage" (
    "day" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("day", "feature", "provider", "outcome")
);

CREATE TABLE "AiAnswer" (
    "eventId" TEXT NOT NULL,
    "questionHash" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "answered" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiAnswer_pkey" PRIMARY KEY ("eventId", "questionHash")
);

ALTER TABLE "AiAnswer" ADD CONSTRAINT "AiAnswer_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
