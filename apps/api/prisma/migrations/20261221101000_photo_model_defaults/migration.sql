-- Set the new model and quality together on pre-upgrade reviewer profiles.
UPDATE "User" SET "preferences" = "preferences" || '{"imageModel":"sunburst","imageQuality":"high"}'::jsonb
WHERE NOT ("preferences" ? 'imageQuality');
