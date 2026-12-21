-- Re-evaluate historical and updated rows without losing source or draft references.
ALTER TABLE "Report" ADD COLUMN "wireEligible" BOOLEAN GENERATED ALWAYS AS (
  "sourceId" NOT IN ('bloomberg','economist','cnbc','reuters')
  OR ("title" || ' ' || "summary") ~* '(^|[^[:alnum:]])(iran|tehran|hormuz)($|[^[:alnum:]])'
) STORED;
UPDATE "Endpoint" SET "etag" = NULL, "modified" = NULL WHERE "sourceId" IN ('bloomberg','economist','cnbc','reuters');
