-- Promo codes. ADDITIVE ONLY: two new tables, one new enum and two new columns on Trip (with defaults).
DO $$ BEGIN
  CREATE TYPE "PromoKind" AS ENUM ('PERCENT', 'FIXED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "PromoCode" (
  "id"             TEXT NOT NULL,
  "code"           TEXT NOT NULL,
  "description"    TEXT,
  "kind"           "PromoKind" NOT NULL,
  "value"          INTEGER NOT NULL,
  "maxDiscountMWK" INTEGER,
  "maxUses"        INTEGER,
  "usedCount"      INTEGER NOT NULL DEFAULT 0,
  "perUserLimit"   INTEGER NOT NULL DEFAULT 1,
  "firstRideOnly"  BOOLEAN NOT NULL DEFAULT false,
  "expiresAt"      TIMESTAMP(3),
  "active"         BOOLEAN NOT NULL DEFAULT true,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PromoCode_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PromoCode_code_key" ON "PromoCode" ("code");

CREATE TABLE IF NOT EXISTS "PromoRedemption" (
  "id"          TEXT NOT NULL,
  "promoId"     TEXT NOT NULL,
  "userId"      TEXT NOT NULL,
  "tripId"      TEXT NOT NULL,
  "discountMWK" INTEGER NOT NULL,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PromoRedemption_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PromoRedemption_promoId_fkey" FOREIGN KEY ("promoId") REFERENCES "PromoCode"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "PromoRedemption_tripId_key" ON "PromoRedemption" ("tripId");
CREATE INDEX IF NOT EXISTS "PromoRedemption_userId_promoId_idx" ON "PromoRedemption" ("userId", "promoId");

ALTER TABLE "Trip" ADD COLUMN IF NOT EXISTS "discountMWK" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Trip" ADD COLUMN IF NOT EXISTS "promoCode" TEXT;
