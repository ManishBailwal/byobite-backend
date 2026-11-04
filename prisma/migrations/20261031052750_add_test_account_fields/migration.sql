-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isTestAccount" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "testAccountAt" TIMESTAMP(3),
ADD COLUMN     "testAccountBy" TEXT;

-- CreateIndex
CREATE INDEX "User_isTestAccount_idx" ON "User"("isTestAccount");
