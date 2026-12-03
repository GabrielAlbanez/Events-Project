-- Optional sender photo for chat notifications. Additive and nullable: existing rows stay untouched.
ALTER TABLE "Notification" ADD COLUMN "image" TEXT;
