CREATE TABLE system_operation_controls (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  request_id TEXT NOT NULL CHECK (length(request_id) = 36),
  phase TEXT NOT NULL CHECK (phase IN ('authorized', 'denied', 'completed', 'failed')),
  operation TEXT NOT NULL CHECK (length(operation) BETWEEN 3 AND 300),
  feature TEXT CHECK (feature IS NULL OR length(feature) BETWEEN 1 AND 100),
  level TEXT NOT NULL CHECK (level IN ('low', 'medium', 'high', 'critical')),
  principal_kind TEXT NOT NULL
    CHECK (principal_kind IN ('anonymous', 'human', 'delegated_agent', 'autonomous_agent', 'service')),
  actor_account_id TEXT REFERENCES system_accounts(id) ON DELETE RESTRICT,
  step_up TEXT NOT NULL CHECK (step_up IN ('verified', 'not_required', 'missing')),
  approval TEXT NOT NULL CHECK (approval IN ('not_required', 'required', 'verified', 'not_verified')),
  reason_code TEXT CHECK (reason_code IS NULL OR length(reason_code) BETWEEN 1 AND 100),
  status INTEGER CHECK (status IS NULL OR status BETWEEN 100 AND 599),
  target_json TEXT NOT NULL CHECK (json_valid(target_json) AND json_type(target_json) = 'object'),
  recorded_at INTEGER NOT NULL,
  UNIQUE (request_id, phase),
  CHECK ((principal_kind = 'anonymous') = (actor_account_id IS NULL)),
  CHECK ((phase = 'denied') = (reason_code IS NOT NULL)),
  CHECK ((phase IN ('completed', 'failed')) = (status IS NOT NULL)),
  CHECK (phase != 'authorized' OR approval IN ('not_required', 'required')),
  CHECK (phase != 'authorized' OR step_up != 'missing')
);
--> statement-breakpoint
CREATE INDEX system_operation_controls_actor ON system_operation_controls(actor_account_id, recorded_at);
--> statement-breakpoint
CREATE INDEX system_operation_controls_operation ON system_operation_controls(operation, recorded_at);
--> statement-breakpoint
CREATE TRIGGER system_operation_controls_outcome BEFORE INSERT ON system_operation_controls
WHEN NEW.phase IN ('completed', 'failed') AND NOT EXISTS (
  SELECT 1 FROM system_operation_controls authorized
  WHERE authorized.request_id = NEW.request_id AND authorized.phase = 'authorized'
    AND authorized.operation = NEW.operation AND authorized.level = NEW.level
    AND authorized.principal_kind = NEW.principal_kind
    AND authorized.actor_account_id IS NEW.actor_account_id
    AND authorized.step_up = NEW.step_up
    AND (authorized.approval = NEW.approval
      OR (authorized.approval = 'required' AND NEW.approval IN ('verified', 'not_verified')))
)
BEGIN SELECT raise(ABORT, 'operation_control_unauthorized'); END;
--> statement-breakpoint
CREATE TRIGGER system_operation_controls_no_update BEFORE UPDATE ON system_operation_controls
BEGIN SELECT raise(ABORT, 'operation_control_append_only'); END;
--> statement-breakpoint
CREATE TRIGGER system_operation_controls_no_delete BEFORE DELETE ON system_operation_controls
BEGIN SELECT raise(ABORT, 'operation_control_append_only'); END;
