/*
  Warnings:

  - A unique constraint covering the columns `[resetTokenHash]` on the table `PasswordReset` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "PasswordReset" ADD COLUMN     "resetTokenExpiresAt" TIMESTAMP(3),
ADD COLUMN     "resetTokenHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "PasswordReset_resetTokenHash_key" ON "PasswordReset"("resetTokenHash");
