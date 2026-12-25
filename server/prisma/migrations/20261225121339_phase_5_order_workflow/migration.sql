-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "acknowledgedAt" TIMESTAMP(3),
ADD COLUMN     "acknowledgedById" TEXT;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_acknowledgedById_fkey" FOREIGN KEY ("acknowledgedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Partial unique index: at most one OPEN session per table. Belt-and-braces alongside app checks,
-- so concurrent attempts to open a second session at the same table hit a DB constraint, not a race.
CREATE UNIQUE INDEX "TableSession_tableId_open_key"
  ON "TableSession" ("tableId")
  WHERE "status" = 'OPEN';
