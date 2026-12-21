ALTER TABLE "DraftImage" ADD COLUMN "provenance" JSONB;

-- Migrate only the old seeded illustration default. Keep explicitly selected conceptual artwork.
UPDATE "User" SET "preferences" = "preferences" || '{"imageStyle":"photo"}'::jsonb
WHERE "preferences"->>'imageStyle' = 'editorial' AND NOT ("preferences" ? 'imageQuality');
