-- AlterTable
ALTER TABLE "owners" ADD COLUMN     "googleSub" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "owners_googleSub_key" ON "owners"("googleSub");
