-- Sales pages: aggregate marketing counters and organizer testimonials. Additive only: no existing table changes.
CREATE TABLE "marketing_metrics" (
    "day" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "marketing_metrics_pkey" PRIMARY KEY ("day","key")
);

CREATE TYPE "TestimonialStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "organizer_testimonials" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "eventName" TEXT,
    "status" "TestimonialStatus" NOT NULL DEFAULT 'PENDING',
    "consentAt" TIMESTAMP(3) NOT NULL,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "organizer_testimonials_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "organizer_testimonials_userId_key" ON "organizer_testimonials"("userId");
CREATE INDEX "organizer_testimonials_status_updatedAt_idx" ON "organizer_testimonials"("status", "updatedAt");
ALTER TABLE "organizer_testimonials" ADD CONSTRAINT "organizer_testimonials_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
