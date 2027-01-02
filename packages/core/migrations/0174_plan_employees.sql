-- 工程の担当者と報告者は会社の従業員ID。工程、案件、報告の識別子と版、参照・削除条件を保つ。
CREATE TABLE plan_phase_revisions_next (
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
  CHECK (json_extract(snapshot_json, '$.kind') IN ('phase', 'milestone')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'cancelled')),
  CHECK (json_extract(snapshot_json, '$.progress') IN ('not_started', 'in_progress', 'done')),
  CHECK (json_extract(snapshot_json, '$.action') IN ('register', 'revise', 'cancel')),
  CHECK ((revision = 1) = (json_extract(snapshot_json, '$.action') = 'register')),
  CHECK ((json_extract(snapshot_json, '$.status') = 'cancelled') = (json_extract(snapshot_json, '$.action') = 'cancel')),
  CHECK (typeof(json_extract(snapshot_json, '$.project_id')) = 'text' AND length(json_extract(snapshot_json, '$.project_id')) = 36),
  CHECK (
    json_extract(snapshot_json, '$.parent_id') IS NULL
    OR (typeof(json_extract(snapshot_json, '$.parent_id')) = 'text' AND length(json_extract(snapshot_json, '$.parent_id')) = 36
      AND json_extract(snapshot_json, '$.parent_id') IS NOT record_id)
  ),
  CHECK (
    json_extract(snapshot_json, '$.assignee_id') IS NULL
    OR (typeof(json_extract(snapshot_json, '$.assignee_id')) = 'text' AND length(json_extract(snapshot_json, '$.assignee_id')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.assignee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*'))
  ),
  CHECK (typeof(json_extract(snapshot_json, '$.depth')) = 'integer' AND json_extract(snapshot_json, '$.depth') BETWEEN 1 AND 3),
  CHECK ((json_extract(snapshot_json, '$.parent_id') IS NULL) = (json_extract(snapshot_json, '$.depth') = 1)),
  CHECK (typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 200),
  CHECK (json_extract(snapshot_json, '$.starts_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.ends_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.starts_on') <= json_extract(snapshot_json, '$.ends_on')),
  CHECK (json_extract(snapshot_json, '$.kind') = 'phase' OR json_extract(snapshot_json, '$.starts_on') = json_extract(snapshot_json, '$.ends_on')),
  CHECK (json_type(snapshot_json, '$.depends_on') = 'array' AND json_array_length(snapshot_json, '$.depends_on') <= 50)
);
--> statement-breakpoint
CREATE TABLE plan_report_revisions_next (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('recorded', 'void')),
  CHECK (json_extract(snapshot_json, '$.action') IN ('record', 'correct', 'void')),
  CHECK ((revision = 1) = (json_extract(snapshot_json, '$.action') = 'record')),
  CHECK ((json_extract(snapshot_json, '$.status') = 'void') = (json_extract(snapshot_json, '$.action') = 'void')),
  CHECK (typeof(json_extract(snapshot_json, '$.phase_id')) = 'text' AND length(json_extract(snapshot_json, '$.phase_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.project_id')) = 'text' AND length(json_extract(snapshot_json, '$.project_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.reporter_id')) = 'text' AND length(json_extract(snapshot_json, '$.reporter_id')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.reporter_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  CHECK (json_extract(snapshot_json, '$.reported_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (typeof(json_extract(snapshot_json, '$.minutes')) = 'integer' AND json_extract(snapshot_json, '$.minutes') BETWEEN 0 AND 1440),
  CHECK (typeof(json_extract(snapshot_json, '$.work')) = 'text' AND length(json_extract(snapshot_json, '$.work')) BETWEEN 1 AND 3000),
  CHECK (typeof(json_extract(snapshot_json, '$.issues')) = 'text' AND length(json_extract(snapshot_json, '$.issues')) <= 3000)
);
--> statement-breakpoint
INSERT INTO plan_phase_revisions_next SELECT * FROM plan_phase_revisions;
--> statement-breakpoint
INSERT INTO plan_report_revisions_next SELECT * FROM plan_report_revisions;
--> statement-breakpoint
DROP TABLE plan_phase_revisions;
--> statement-breakpoint
DROP TABLE plan_report_revisions;
--> statement-breakpoint
ALTER TABLE plan_phase_revisions_next RENAME TO plan_phase_revisions;
--> statement-breakpoint
ALTER TABLE plan_report_revisions_next RENAME TO plan_report_revisions;
--> statement-breakpoint
CREATE INDEX plan_phase_project ON plan_phase_revisions(json_extract(snapshot_json, '$.project_id'));
--> statement-breakpoint
CREATE INDEX plan_phase_parent ON plan_phase_revisions(json_extract(snapshot_json, '$.parent_id'));
--> statement-breakpoint
CREATE INDEX plan_report_day ON plan_report_revisions(
  json_extract(snapshot_json, '$.phase_id'),
  json_extract(snapshot_json, '$.reporter_id'),
  json_extract(snapshot_json, '$.reported_on')
);
--> statement-breakpoint
CREATE INDEX plan_report_project ON plan_report_revisions(json_extract(snapshot_json, '$.project_id'));
--> statement-breakpoint
CREATE TRIGGER plan_phase_append BEFORE INSERT ON plan_phase_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM plan_phase_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER plan_phase_final BEFORE INSERT ON plan_phase_revisions
WHEN EXISTS (
  SELECT 1 FROM plan_phase_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'cancelled'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_phase_cancelled'); END;
--> statement-breakpoint
CREATE TRIGGER plan_phase_fixed BEFORE INSERT ON plan_phase_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM plan_phase_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.project_id') IS json_extract(NEW.snapshot_json, '$.project_id')
    AND json_extract(first.snapshot_json, '$.parent_id') IS json_extract(NEW.snapshot_json, '$.parent_id')
    AND json_extract(first.snapshot_json, '$.kind') IS json_extract(NEW.snapshot_json, '$.kind')
    AND json_extract(first.snapshot_json, '$.depth') IS json_extract(NEW.snapshot_json, '$.depth')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_phase_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER plan_phase_limit BEFORE INSERT ON plan_phase_revisions
WHEN NEW.revision = 1 AND (
  SELECT count(DISTINCT record_id) FROM plan_phase_revisions
  WHERE json_extract(snapshot_json, '$.project_id') = json_extract(NEW.snapshot_json, '$.project_id')
) >= 300
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_phase_limit'); END;
--> statement-breakpoint
CREATE TRIGGER plan_phase_parent BEFORE INSERT ON plan_phase_revisions
WHEN NEW.revision = 1 AND json_extract(NEW.snapshot_json, '$.parent_id') IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM plan_phase_revisions parent
  WHERE parent.record_id = json_extract(NEW.snapshot_json, '$.parent_id')
    AND parent.revision = (SELECT max(head.revision) FROM plan_phase_revisions head WHERE head.record_id = parent.record_id)
    AND json_extract(parent.snapshot_json, '$.status') = 'active'
    AND json_extract(parent.snapshot_json, '$.kind') = 'phase'
    AND json_extract(parent.snapshot_json, '$.project_id') IS json_extract(NEW.snapshot_json, '$.project_id')
    AND json_extract(parent.snapshot_json, '$.depth') + 1 = json_extract(NEW.snapshot_json, '$.depth')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_parent_unavailable'); END;
--> statement-breakpoint
CREATE TRIGGER plan_phase_children BEFORE INSERT ON plan_phase_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'cancelled' AND EXISTS (
  SELECT 1 FROM plan_phase_revisions child
  WHERE json_extract(child.snapshot_json, '$.parent_id') = NEW.record_id
    AND child.revision = (SELECT max(head.revision) FROM plan_phase_revisions head WHERE head.record_id = child.record_id)
    AND json_extract(child.snapshot_json, '$.status') = 'active'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_phase_has_children'); END;
--> statement-breakpoint
CREATE TRIGGER plan_phase_dependency BEFORE INSERT ON plan_phase_revisions
WHEN (
  SELECT count(*) FROM json_each(NEW.snapshot_json, '$.depends_on')
) IS NOT (
  SELECT count(DISTINCT value) FROM json_each(NEW.snapshot_json, '$.depends_on')
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.depends_on') dependency
  WHERE dependency.type IS NOT 'text'
    OR dependency.value IS NEW.record_id
    OR NOT EXISTS (
      SELECT 1 FROM plan_phase_revisions first
      WHERE first.record_id = dependency.value AND first.revision = 1
        AND json_extract(first.snapshot_json, '$.project_id') IS json_extract(NEW.snapshot_json, '$.project_id')
    )
    OR (
      NOT EXISTS (
        SELECT 1 FROM plan_phase_revisions previous, json_each(previous.snapshot_json, '$.depends_on') kept
        WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
          AND kept.value = dependency.value
      )
      AND EXISTS (
        SELECT 1 FROM plan_phase_revisions latest
        WHERE latest.record_id = dependency.value
          AND latest.revision = (SELECT max(head.revision) FROM plan_phase_revisions head WHERE head.record_id = latest.record_id)
          AND json_extract(latest.snapshot_json, '$.status') = 'cancelled'
      )
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_dependency_unavailable'); END;
--> statement-breakpoint
CREATE TRIGGER plan_phase_cycle BEFORE INSERT ON plan_phase_revisions
WHEN EXISTS (
  WITH RECURSIVE reach(id) AS (
    SELECT value FROM json_each(NEW.snapshot_json, '$.depends_on')
    UNION
    SELECT next.value FROM reach
    JOIN plan_phase_revisions step ON step.record_id = reach.id
      AND step.revision = (SELECT max(head.revision) FROM plan_phase_revisions head WHERE head.record_id = step.record_id)
    JOIN json_each(step.snapshot_json, '$.depends_on') next
    WHERE reach.id IS NOT NEW.record_id
  )
  SELECT 1 FROM reach WHERE id = NEW.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_dependency_cycle'); END;
--> statement-breakpoint
CREATE TRIGGER plan_phase_no_update BEFORE UPDATE ON plan_phase_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER plan_report_append BEFORE INSERT ON plan_report_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM plan_report_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER plan_report_final BEFORE INSERT ON plan_report_revisions
WHEN EXISTS (
  SELECT 1 FROM plan_report_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'void'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_report_void'); END;
--> statement-breakpoint
CREATE TRIGGER plan_report_no_update BEFORE UPDATE ON plan_report_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER plan_phase_no_delete BEFORE DELETE ON plan_phase_revisions
WHEN EXISTS (
  SELECT 1 FROM plan_phase_revisions child
  WHERE json_extract(child.snapshot_json, '$.parent_id') = OLD.record_id
    AND child.record_id IS NOT OLD.record_id
) OR EXISTS (
  SELECT 1 FROM plan_phase_revisions other, json_each(other.snapshot_json, '$.depends_on') dependency
  WHERE other.record_id IS NOT OLD.record_id AND dependency.value = OLD.record_id
    AND other.revision = (SELECT max(head.revision) FROM plan_phase_revisions head WHERE head.record_id = other.record_id)
) OR EXISTS (
  SELECT 1 FROM plan_report_revisions report
  WHERE json_extract(report.snapshot_json, '$.phase_id') = OLD.record_id
    AND report.revision = (SELECT max(head.revision) FROM plan_report_revisions head WHERE head.record_id = report.record_id)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:plan_phase_referenced'); END;
--> statement-breakpoint
CREATE TRIGGER plan_report_fixed BEFORE INSERT ON plan_report_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM plan_report_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.project_id') IS json_extract(NEW.snapshot_json, '$.project_id')
    AND json_extract(first.snapshot_json, '$.reporter_id') IS json_extract(NEW.snapshot_json, '$.reporter_id')
    AND json_extract(first.snapshot_json, '$.reported_on') IS json_extract(NEW.snapshot_json, '$.reported_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_report_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER plan_report_assignee BEFORE INSERT ON plan_report_revisions
WHEN json_extract(NEW.snapshot_json, '$.phase_id') IS NOT (
  SELECT json_extract(previous.snapshot_json, '$.phase_id') FROM plan_report_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
) AND NOT EXISTS (
  SELECT 1 FROM plan_phase_revisions phase
  WHERE phase.record_id = json_extract(NEW.snapshot_json, '$.phase_id')
    AND phase.revision = (SELECT max(head.revision) FROM plan_phase_revisions head WHERE head.record_id = phase.record_id)
    AND json_extract(phase.snapshot_json, '$.status') = 'active'
    AND json_extract(phase.snapshot_json, '$.assignee_id') IS json_extract(NEW.snapshot_json, '$.reporter_id')
    AND json_extract(phase.snapshot_json, '$.project_id') IS json_extract(NEW.snapshot_json, '$.project_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_reporter_not_assigned'); END;
--> statement-breakpoint
CREATE TRIGGER plan_report_unique BEFORE INSERT ON plan_report_revisions
WHEN json_extract(NEW.snapshot_json, '$.phase_id') IS NOT (
  SELECT json_extract(previous.snapshot_json, '$.phase_id') FROM plan_report_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
) AND EXISTS (
  SELECT 1 FROM plan_report_revisions other
  WHERE json_extract(other.snapshot_json, '$.phase_id') = json_extract(NEW.snapshot_json, '$.phase_id')
    AND json_extract(other.snapshot_json, '$.reporter_id') = json_extract(NEW.snapshot_json, '$.reporter_id')
    AND json_extract(other.snapshot_json, '$.reported_on') = json_extract(NEW.snapshot_json, '$.reported_on')
    AND other.record_id IS NOT NEW.record_id
    AND other.revision = (SELECT max(head.revision) FROM plan_report_revisions head WHERE head.record_id = other.record_id)
    AND json_extract(other.snapshot_json, '$.status') = 'recorded'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:plan_report_duplicate'); END;
