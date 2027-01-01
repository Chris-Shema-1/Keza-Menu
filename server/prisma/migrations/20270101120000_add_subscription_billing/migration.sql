-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELLED');

-- AlterTable
ALTER TABLE "Restaurant"
  ADD COLUMN "subscriptionStatus" "SubscriptionStatus" NOT NULL DEFAULT 'TRIALING',
  ADD COLUMN "subscriptionProvider" TEXT,
  ADD COLUMN "subscriptionId" TEXT,
  ADD COLUMN "subscriptionCustomerId" TEXT,
  ADD COLUMN "subscriptionCurrentPeriodEnd" TIMESTAMP(3),
  ADD COLUMN "trialEndsAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "Restaurant_subscriptionId_key" ON "Restaurant"("subscriptionId");

-- Backfill trialEndsAt for existing restaurants (14-day trial from now)
UPDATE "Restaurant"
   SET "trialEndsAt" = now() + interval '14 days'
 WHERE "trialEndsAt" IS NULL
   AND "slug" <> '_platform';

-- CreateTable
CREATE TABLE "SubscriptionEvent" (
  "id" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "providerEventId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "SubscriptionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionEvent_providerEventId_key" ON "SubscriptionEvent"("providerEventId");

-- CreateIndex
CREATE INDEX "SubscriptionEvent_restaurantId_receivedAt_idx" ON "SubscriptionEvent"("restaurantId", "receivedAt");

-- AddForeignKey
ALTER TABLE "SubscriptionEvent"
  ADD CONSTRAINT "SubscriptionEvent_restaurantId_fkey"
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
