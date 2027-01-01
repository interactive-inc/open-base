-- 運行計画、点呼、交通安全教育の事実。運転実績と酒気帯びの確認は既存の記録に残す。
CREATE TABLE driving_activity_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (CASE WHEN revision = 1 THEN json_type(snapshot_json, '$.reason') IS 'null'
    ELSE json_type(snapshot_json, '$.reason') IS 'text' AND length(trim(json_extract(snapshot_json, '$.reason'))) > 0 END),
  CHECK (length(json_extract(snapshot_json, '$.driver_employee_id')) IS 36),
  CHECK (json_type(snapshot_json, '$.recorded_on') IS 'text' AND date(json_extract(snapshot_json, '$.recorded_on')) IS json_extract(snapshot_json, '$.recorded_on')),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') = 'recorded' OR
    (revision > 1 AND json_extract(snapshot_json, '$.status') = 'voided'), 0)),
  CHECK (coalesce(CASE json_extract(snapshot_json, '$.kind')
    WHEN 'plan' THEN length(json_extract(snapshot_json, '$.vehicle_id')) = 36
      AND julianday(json_extract(snapshot_json, '$.started_at')) < julianday(json_extract(snapshot_json, '$.ended_at'))
      AND (json_type(snapshot_json, '$.relief_driver_employee_id') IS 'null'
        OR (length(json_extract(snapshot_json, '$.relief_driver_employee_id')) = 36
          AND json_extract(snapshot_json, '$.relief_driver_employee_id') <> json_extract(snapshot_json, '$.driver_employee_id')))
    WHEN 'roll_call' THEN length(json_extract(snapshot_json, '$.vehicle_id')) = 36
      AND julianday(json_extract(snapshot_json, '$.conducted_at')) IS NOT NULL
      AND json_extract(snapshot_json, '$.decision') IN ('proceed','hold','cancel')
    WHEN 'training' THEN length(json_extract(snapshot_json, '$.instructor_employee_id')) = 36
      AND julianday(json_extract(snapshot_json, '$.started_at')) < julianday(json_extract(snapshot_json, '$.ended_at'))
  END, 0))
);
--> statement-breakpoint
CREATE INDEX driving_activity_vehicle ON driving_activity_revisions(json_extract(snapshot_json, '$.vehicle_id'));
--> statement-breakpoint
CREATE INDEX driving_activity_driver ON driving_activity_revisions(json_extract(snapshot_json, '$.driver_employee_id'));
--> statement-breakpoint
CREATE TRIGGER driving_activity_revision_append BEFORE INSERT ON driving_activity_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM driving_activity_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR EXISTS (
    SELECT 1 FROM driving_activity_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'voided'
        OR json_extract(previous.snapshot_json, '$.driver_employee_id') IS NOT json_extract(NEW.snapshot_json, '$.driver_employee_id')
        OR json_extract(previous.snapshot_json, '$.kind') IS NOT json_extract(NEW.snapshot_json, '$.kind')
        OR json_extract(previous.snapshot_json, '$.vehicle_id') IS NOT json_extract(NEW.snapshot_json, '$.vehicle_id'))
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER driving_activity_no_update BEFORE UPDATE ON driving_activity_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER driving_activity_no_delete BEFORE DELETE ON driving_activity_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
