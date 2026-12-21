CREATE TABLE "DraftImage" (
    "draftId" TEXT PRIMARY KEY REFERENCES "Draft"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "jobId" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "error" TEXT,
    "prompt" TEXT NOT NULL DEFAULT '',
    "revision" TEXT,
    "model" TEXT,
    "png" BYTEA,
    "caption" TEXT NOT NULL DEFAULT '',
    "alt" TEXT NOT NULL DEFAULT ''
);
