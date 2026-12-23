-- What the driver's insurance covers. ADDITIVE ONLY.
ALTER TABLE "DriverKyc" ADD COLUMN IF NOT EXISTS "insuranceCover" TEXT;
