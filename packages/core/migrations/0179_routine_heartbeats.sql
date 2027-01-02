-- 実行ごとの最新の報告。定義を削除したときに一緒に消す。
CREATE TABLE routine_heartbeats (
  id TEXT PRIMARY KEY NOT NULL,
  agent_id TEXT NOT NULL REFERENCES system_principals(id),
  definition_id TEXT NOT NULL,
  definition_revision INTEGER NOT NULL CHECK (definition_revision > 0),
  host_id TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence BETWEEN 1 AND 9007199254740991),
  state TEXT NOT NULL CHECK (state IN ('starting', 'ready', 'degraded', 'stopped')),
  applied_revision TEXT,
  last_heartbeat_at TEXT NOT NULL,
  next_report_at TEXT NOT NULL,
  stopped_at TEXT,
  FOREIGN KEY (definition_id, definition_revision) REFERENCES routine_definitions(id, revision) ON DELETE CASCADE,
  CHECK ((state = 'stopped') = (stopped_at IS NOT NULL)),
  CHECK (next_report_at > last_heartbeat_at)
);
--> statement-breakpoint
CREATE INDEX routine_heartbeats_definition ON routine_heartbeats(definition_id, definition_revision, id);
