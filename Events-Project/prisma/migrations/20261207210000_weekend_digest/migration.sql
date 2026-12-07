-- Weekend digest: opt-in preference per user. Additive only: no existing table changes.
CREATE TABLE "digest_preferences" (
    "userId" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "viaPush" BOOLEAN NOT NULL DEFAULT true,
    "viaEmail" BOOLEAN NOT NULL DEFAULT false,
    "consentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSentAt" TIMESTAMP(3),

    CONSTRAINT "digest_preferences_pkey" PRIMARY KEY ("userId")
);

CREATE INDEX "digest_preferences_city_idx" ON "digest_preferences"("city");

CREATE INDEX "digest_preferences_lastSentAt_idx" ON "digest_preferences"("lastSentAt");

ALTER TABLE "digest_preferences" ADD CONSTRAINT "digest_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
