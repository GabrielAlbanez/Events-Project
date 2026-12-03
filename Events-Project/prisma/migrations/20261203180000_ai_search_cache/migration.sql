-- Cache of AI search answers by request text. Additive: a new table, existing data untouched.
CREATE TABLE "AiSearchCache" (
    "key" TEXT NOT NULL,
    "intent" JSONB NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSearchCache_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "AiSearchCache_expiresAt_idx" ON "AiSearchCache"("expiresAt");
