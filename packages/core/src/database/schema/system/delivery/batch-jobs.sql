CREATE TABLE system_batch_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id TEXT UNIQUE,
  name TEXT NOT NULL
    CHECK (length(name) BETWEEN 1 AND 200),
  status TEXT NOT NULL
    CHECK (status IN ('running', 'completed', 'failed')),
  started_at INTEGER,
  finished_at INTEGER,
  message TEXT,
  CHECK (finished_at IS NULL OR started_at IS NULL OR finished_at >= started_at)
);

CREATE INDEX system_batch_jobs_status_idx
  ON system_batch_jobs (status, id);


