-- 従業員の識別子だけを会社の書式に合わせる。割当の履歴と参照先の識別子はそのまま写す。
CREATE TABLE license_revisions_next (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'ended')),
  CHECK (json_extract(snapshot_json, '$.action') IN ('register', 'amend', 'end')),
  CHECK ((revision = 1) = (json_extract(snapshot_json, '$.action') = 'register')),
  CHECK ((json_extract(snapshot_json, '$.status') = 'ended') = (json_extract(snapshot_json, '$.action') = 'end')),
  CHECK (typeof(json_extract(snapshot_json, '$.seats')) = 'integer' AND json_extract(snapshot_json, '$.seats') BETWEEN 1 AND 100000),
  CHECK (typeof(json_extract(snapshot_json, '$.owner_id')) = 'text' AND length(json_extract(snapshot_json, '$.owner_id')) BETWEEN 1 AND 128 AND json_extract(snapshot_json, '$.owner_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*'))
);
--> statement-breakpoint
CREATE TABLE license_assignment_revisions_next (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision IN (1, 2)),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (typeof(json_extract(snapshot_json, '$.license_id')) = 'text' AND length(json_extract(snapshot_json, '$.license_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.employee_id')) BETWEEN 1 AND 128 AND json_extract(snapshot_json, '$.employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  CHECK (typeof(json_extract(snapshot_json, '$.assigned_by')) = 'text' AND length(json_extract(snapshot_json, '$.assigned_by')) BETWEEN 1 AND 128 AND json_extract(snapshot_json, '$.assigned_by') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  CHECK (json_extract(snapshot_json, '$.assigned_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK ((revision = 1) = (json_extract(snapshot_json, '$.revoked_on') IS NULL)),
  CHECK ((json_extract(snapshot_json, '$.revoked_on') IS NULL) = (json_extract(snapshot_json, '$.revoked_by') IS NULL)),
  CHECK (json_extract(snapshot_json, '$.revoked_on') IS NULL OR json_extract(snapshot_json, '$.revoked_on') >= json_extract(snapshot_json, '$.assigned_on'))
);
--> statement-breakpoint
INSERT INTO license_revisions_next SELECT * FROM license_revisions;
--> statement-breakpoint
INSERT INTO license_assignment_revisions_next SELECT * FROM license_assignment_revisions;
--> statement-breakpoint
DROP TRIGGER license_assignment_seats;
--> statement-breakpoint
DROP TRIGGER license_seats_cover;
--> statement-breakpoint
DROP TRIGGER license_no_delete;
--> statement-breakpoint
DROP TABLE license_assignment_revisions;
--> statement-breakpoint
DROP TABLE license_revisions;
--> statement-breakpoint
ALTER TABLE license_revisions_next RENAME TO license_revisions;
--> statement-breakpoint
ALTER TABLE license_assignment_revisions_next RENAME TO license_assignment_revisions;
--> statement-breakpoint
CREATE INDEX license_renews_on ON license_revisions(json_extract(snapshot_json, '$.renews_on'));
--> statement-breakpoint
CREATE INDEX license_assignment_license ON license_assignment_revisions(json_extract(snapshot_json, '$.license_id'), revision);
--> statement-breakpoint
CREATE INDEX license_assignment_employee ON license_assignment_revisions(json_extract(snapshot_json, '$.employee_id'), revision);
--> statement-breakpoint
CREATE TRIGGER license_append BEFORE INSERT ON license_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM license_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER license_ended_final BEFORE INSERT ON license_revisions
WHEN EXISTS (
  SELECT 1 FROM license_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'ended'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:license_ended'); END;
--> statement-breakpoint
CREATE TRIGGER license_seats_cover BEFORE INSERT ON license_revisions
WHEN (
  SELECT count(*) FROM license_assignment_revisions held
  WHERE json_extract(held.snapshot_json, '$.license_id') = NEW.record_id AND held.revision = 1
    AND NOT EXISTS (
      SELECT 1 FROM license_assignment_revisions revoked
      WHERE revoked.record_id = held.record_id AND revoked.revision = 2
    )
) > CASE
  WHEN json_extract(NEW.snapshot_json, '$.status') = 'ended' THEN 0
  ELSE json_extract(NEW.snapshot_json, '$.seats')
END
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:license_seats_below_assigned'); END;
--> statement-breakpoint
CREATE TRIGGER license_no_update BEFORE UPDATE ON license_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER license_no_delete BEFORE DELETE ON license_revisions
WHEN EXISTS (
  SELECT 1 FROM license_assignment_revisions assignment
  WHERE json_extract(assignment.snapshot_json, '$.license_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:license_referenced'); END;
--> statement-breakpoint
CREATE TRIGGER license_assignment_append BEFORE INSERT ON license_assignment_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM license_assignment_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER license_assignment_fixed BEFORE INSERT ON license_assignment_revisions
WHEN NEW.revision = 2 AND NOT EXISTS (
  SELECT 1 FROM license_assignment_revisions assigned
  WHERE assigned.record_id = NEW.record_id AND assigned.revision = 1
    AND json_extract(assigned.snapshot_json, '$.license_id') IS json_extract(NEW.snapshot_json, '$.license_id')
    AND json_extract(assigned.snapshot_json, '$.employee_id') IS json_extract(NEW.snapshot_json, '$.employee_id')
    AND json_extract(assigned.snapshot_json, '$.assigned_on') IS json_extract(NEW.snapshot_json, '$.assigned_on')
    AND json_extract(assigned.snapshot_json, '$.assigned_by') IS json_extract(NEW.snapshot_json, '$.assigned_by')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:license_assignment_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER license_assignment_seats BEFORE INSERT ON license_assignment_revisions
WHEN NEW.revision = 1 AND NOT EXISTS (
  SELECT 1 FROM license_revisions license
  WHERE license.record_id = json_extract(NEW.snapshot_json, '$.license_id')
    AND license.revision = (
      SELECT max(revision) FROM license_revisions latest WHERE latest.record_id = license.record_id
    )
    AND json_extract(license.snapshot_json, '$.status') = 'active'
    AND json_extract(license.snapshot_json, '$.seats') > (
      SELECT count(*) FROM license_assignment_revisions held
      WHERE json_extract(held.snapshot_json, '$.license_id') = license.record_id AND held.revision = 1
        AND NOT EXISTS (
          SELECT 1 FROM license_assignment_revisions revoked
          WHERE revoked.record_id = held.record_id AND revoked.revision = 2
        )
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:license_seats_exhausted'); END;
--> statement-breakpoint
CREATE TRIGGER license_assignment_once BEFORE INSERT ON license_assignment_revisions
WHEN NEW.revision = 1 AND EXISTS (
  SELECT 1 FROM license_assignment_revisions held
  WHERE json_extract(held.snapshot_json, '$.license_id') = json_extract(NEW.snapshot_json, '$.license_id')
    AND json_extract(held.snapshot_json, '$.employee_id') = json_extract(NEW.snapshot_json, '$.employee_id')
    AND held.revision = 1
    AND NOT EXISTS (
      SELECT 1 FROM license_assignment_revisions revoked
      WHERE revoked.record_id = held.record_id AND revoked.revision = 2
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:license_already_assigned'); END;
--> statement-breakpoint
CREATE TRIGGER license_assignment_no_update BEFORE UPDATE ON license_assignment_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
