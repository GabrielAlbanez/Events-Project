-- Search alerts, event translations and content flags (additive: new tables only).
CREATE TABLE "search_alerts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "search_alerts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "event_translations" (
    "eventId" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_translations_pkey" PRIMARY KEY ("eventId", "lang")
);

CREATE TABLE "content_flags" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventId" TEXT,
    "excerpt" TEXT NOT NULL,
    "reasons" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "content_flags_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "search_alerts_userId_idx" ON "search_alerts"("userId");
CREATE INDEX "search_alerts_checkedAt_idx" ON "search_alerts"("checkedAt");
CREATE UNIQUE INDEX "content_flags_kind_sourceId_key" ON "content_flags"("kind", "sourceId");
CREATE INDEX "content_flags_status_createdAt_idx" ON "content_flags"("status", "createdAt");
CREATE INDEX "content_flags_userId_idx" ON "content_flags"("userId");
CREATE INDEX "content_flags_eventId_idx" ON "content_flags"("eventId");

ALTER TABLE "search_alerts" ADD CONSTRAINT "search_alerts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "event_translations" ADD CONSTRAINT "event_translations_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "content_flags" ADD CONSTRAINT "content_flags_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "content_flags" ADD CONSTRAINT "content_flags_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
