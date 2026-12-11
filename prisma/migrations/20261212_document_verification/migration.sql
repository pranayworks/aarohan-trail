-- Records how each driver document was verified (original seen in person, or confirmed with the issuer). ADDITIVE ONLY.
ALTER TABLE "DriverKyc" ADD COLUMN IF NOT EXISTS "verification" JSONB;
