-- Measured sharing: daily share counters per event. Additive only: no existing column or row changes.
ALTER TABLE "EventMetric" ADD COLUMN "shares" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EventMetric" ADD COLUMN "shareVisits" INTEGER NOT NULL DEFAULT 0;
