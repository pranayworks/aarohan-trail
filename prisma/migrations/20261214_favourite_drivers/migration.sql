-- Favourite captains. ADDITIVE ONLY: one new table, nothing existing is changed.
CREATE TABLE IF NOT EXISTS "FavouriteDriver" (
    "id" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FavouriteDriver_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "FavouriteDriver_riderId_driverId_key" ON "FavouriteDriver"("riderId", "driverId");
CREATE INDEX IF NOT EXISTS "FavouriteDriver_riderId_idx" ON "FavouriteDriver"("riderId");
DO $$ BEGIN
  ALTER TABLE "FavouriteDriver" ADD CONSTRAINT "FavouriteDriver_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "FavouriteDriver" ADD CONSTRAINT "FavouriteDriver_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
