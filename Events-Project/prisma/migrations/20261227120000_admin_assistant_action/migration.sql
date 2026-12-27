-- Admin assistant: pending actions and audit log in one table. Additive only: a new table, nothing existing changes.
CREATE TABLE "AdminAssistantAction" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "tool" TEXT NOT NULL,
    "phrase" VARCHAR(300) NOT NULL,
    "params" JSONB NOT NULL,
    "paramsHash" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "result" TEXT,
    "snapshot" JSONB,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminAssistantAction_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AdminAssistantAction_adminId_createdAt_idx" ON "AdminAssistantAction"("adminId", "createdAt");

CREATE INDEX "AdminAssistantAction_status_expiresAt_idx" ON "AdminAssistantAction"("status", "expiresAt");
