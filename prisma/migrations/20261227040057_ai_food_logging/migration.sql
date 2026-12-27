-- AlterTable
ALTER TABLE "food_entries" ADD COLUMN     "dishId" TEXT,
ADD COLUMN     "editedAt" TIMESTAMP(3),
ADD COLUMN     "parseId" UUID;

-- CreateTable
CREATE TABLE "food_log_parses" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "rawText" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "savedItems" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "savedAt" TIMESTAMP(3),

    CONSTRAINT "food_log_parses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "food_log_parses_ownerId_createdAt_idx" ON "food_log_parses"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "food_log_parses_createdAt_idx" ON "food_log_parses"("createdAt");

-- AddForeignKey
ALTER TABLE "food_log_parses" ADD CONSTRAINT "food_log_parses_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "owners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Guards that back up the server-side validation.
ALTER TABLE "food_log_parses"
  ADD CONSTRAINT "food_log_parses_status" CHECK ("status" IN ('ok', 'no_food', 'failed')),
  ADD CONSTRAINT "food_log_parses_raw_text_len" CHECK (length("rawText") BETWEEN 1 AND 1000);

ALTER TABLE "food_entries"
  ADD CONSTRAINT "food_entries_dish_id_len" CHECK ("dishId" IS NULL OR length("dishId") BETWEEN 1 AND 60);
