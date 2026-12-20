-- 面談、アンケートと回答、社内の資料、クライアント案件と工数、予算の下書き、在庫の置き場と品目、作業の依頼を、
-- 危険度の低い記録として訂正と削除をできるようにする（判断 013）。版の上書きは引き続き拒否し、消したことは監査に残す。
-- 決定の記録、確定した予算、入出庫と棚卸、成果を承認した作業は今のまま残す。
--> statement-breakpoint
DROP TRIGGER meeting_catalog_no_delete;
--> statement-breakpoint
DROP TRIGGER survey_catalog_no_delete;
--> statement-breakpoint
DROP TRIGGER survey_response_catalog_no_delete;
--> statement-breakpoint
DROP TRIGGER document_catalog_no_delete;
--> statement-breakpoint
CREATE TRIGGER document_catalog_decision_kept BEFORE DELETE ON document_catalog_revisions
WHEN json_extract(OLD.snapshot_json, '$.content.kind') = 'decision'
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:article_decision'); END;
--> statement-breakpoint
CREATE TRIGGER document_catalog_no_delete BEFORE DELETE ON document_catalog_revisions
WHEN EXISTS (
  SELECT 1 FROM document_catalog_revisions citing, json_each(citing.snapshot_json, '$.content.sources') source
  WHERE json_extract(source.value, '$.id') = OLD.record_id AND citing.record_id IS NOT OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:article_referenced'); END;
--> statement-breakpoint
DROP TRIGGER budget_no_delete;
--> statement-breakpoint
CREATE TRIGGER budget_no_delete BEFORE DELETE ON budget_revisions
WHEN EXISTS (
  SELECT 1 FROM budget_revisions confirmed
  WHERE confirmed.record_id = OLD.record_id AND json_extract(confirmed.snapshot_json, '$.status') = 'confirmed'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:budget_confirmed'); END;
--> statement-breakpoint
CREATE TRIGGER budget_reason_kept BEFORE INSERT ON budget_revisions
WHEN (
  json_type(NEW.snapshot_json, '$.reason') IS NOT 'text'
  OR length(trim(json_extract(NEW.snapshot_json, '$.reason'))) NOT BETWEEN 1 AND 1000
) AND (
  json_extract(NEW.snapshot_json, '$.change.type') = 'confirmed'
  OR json_type(NEW.snapshot_json, '$.confirmation') = 'object'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:budget_reason_required'); END;
--> statement-breakpoint
DROP TRIGGER task_evidence_delete;
--> statement-breakpoint
CREATE TRIGGER task_evidence_delete BEFORE DELETE ON task_evidence
WHEN EXISTS (SELECT 1 FROM task_revisions approved WHERE approved.work_item_id = OLD.work_item_id AND approved.action = 'approve')
BEGIN SELECT RAISE(ABORT, 'work_item_approved'); END;
--> statement-breakpoint
DROP TRIGGER task_revisions_delete;
--> statement-breakpoint
CREATE TRIGGER task_revisions_delete BEFORE DELETE ON task_revisions
WHEN EXISTS (SELECT 1 FROM task_revisions approved WHERE approved.work_item_id = OLD.work_item_id AND approved.action = 'approve')
BEGIN SELECT RAISE(ABORT, 'work_item_approved'); END;
--> statement-breakpoint
DROP TRIGGER tasks_delete;
--> statement-breakpoint
CREATE TRIGGER tasks_delete BEFORE DELETE ON tasks
WHEN EXISTS (SELECT 1 FROM task_revisions approved WHERE approved.work_item_id = OLD.id AND approved.action = 'approve')
BEGIN SELECT RAISE(ABORT, 'work_item_approved'); END;
--> statement-breakpoint
DROP VIEW project_current;
--> statement-breakpoint
CREATE TABLE project_revisions_next (
  record_id TEXT NOT NULL REFERENCES project_records(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  reason TEXT CHECK (reason IS NULL OR length(trim(reason)) BETWEEN 1 AND 3000),
  recorded_at TEXT NOT NULL,
  request_id TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  customer_id TEXT GENERATED ALWAYS AS (json_extract(snapshot_json, '$.customer_id')) VIRTUAL,
  project_id TEXT GENERATED ALWAYS AS (json_extract(snapshot_json, '$.project_id')) VIRTUAL,
  owner_employee_id TEXT GENERATED ALWAYS AS (json_extract(snapshot_json, '$.owner_employee_id')) VIRTUAL REFERENCES company_employees(id),
  project_kind TEXT GENERATED ALWAYS AS ('project') VIRTUAL,
  FOREIGN KEY (project_id, project_kind) REFERENCES project_records(id, kind),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1)
);
--> statement-breakpoint
INSERT INTO project_revisions_next (record_id, revision, actor_account_id, idempotency_key, reason, recorded_at, request_id, snapshot_json)
SELECT record_id, revision, actor_account_id, idempotency_key, reason, recorded_at, request_id, snapshot_json FROM project_revisions;
--> statement-breakpoint
DROP TABLE project_revisions;
--> statement-breakpoint
ALTER TABLE project_revisions_next RENAME TO project_revisions;
--> statement-breakpoint
CREATE INDEX project_order_line ON project_revisions(json_extract(snapshot_json,'$.allocation.order_id'),json_extract(snapshot_json,'$.allocation.line_number'));
--> statement-breakpoint
CREATE INDEX project_revisions_by_project ON project_revisions(project_id, record_id, revision);
--> statement-breakpoint
CREATE TRIGGER project_append_revision BEFORE INSERT ON project_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM project_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR json_extract(NEW.snapshot_json, '$.kind') IS NOT (SELECT kind FROM project_records WHERE id = NEW.record_id)
  OR (json_extract(NEW.snapshot_json, '$.kind') = 'effort' AND NEW.revision > 1 AND NEW.project_id IS NOT
    (SELECT project_id FROM project_revisions WHERE record_id = NEW.record_id AND revision = 1))
BEGIN SELECT raise(ABORT, 'client_project_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER project_no_revision_update BEFORE UPDATE ON project_revisions
BEGIN SELECT raise(ABORT, 'client_project_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER project_no_revision_delete BEFORE DELETE ON project_revisions
WHEN EXISTS (SELECT 1 FROM project_revisions effort WHERE effort.project_id = OLD.record_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:client_project_referenced'); END;
--> statement-breakpoint
CREATE VIEW project_current AS
SELECT record.id, record.kind, record.employee_id, history.*
FROM project_records record JOIN project_revisions history
  ON history.record_id = record.id
WHERE history.revision = (SELECT max(latest.revision) FROM project_revisions latest WHERE latest.record_id = record.id);
--> statement-breakpoint
DROP TRIGGER inventory_stocktake_location_known;
--> statement-breakpoint
DROP TRIGGER inventory_entry_location_active;
--> statement-breakpoint
CREATE TABLE inventory_location_revisions_next (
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
  CHECK (typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 200),
  CHECK (json_type(snapshot_json, '$.code') = 'null' OR (typeof(json_extract(snapshot_json, '$.code')) = 'text' AND length(json_extract(snapshot_json, '$.code')) BETWEEN 1 AND 50)),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'closed')),
  CHECK (typeof(json_extract(snapshot_json, '$.effective_on')) = 'text' AND length(json_extract(snapshot_json, '$.effective_on')) = 10),
  CHECK (json_type(snapshot_json, '$.reason') IS NULL OR (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000))
);
--> statement-breakpoint
INSERT INTO inventory_location_revisions_next (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM inventory_location_revisions;
--> statement-breakpoint
DROP TABLE inventory_location_revisions;
--> statement-breakpoint
ALTER TABLE inventory_location_revisions_next RENAME TO inventory_location_revisions;
--> statement-breakpoint
CREATE TRIGGER inventory_location_revision_append BEFORE INSERT ON inventory_location_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM inventory_location_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_location_revision_no_update BEFORE UPDATE ON inventory_location_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_location_revision_no_delete BEFORE DELETE ON inventory_location_revisions
WHEN EXISTS (SELECT 1 FROM inventory_entries entry WHERE entry.location_id = OLD.record_id)
  OR EXISTS (
    SELECT 1 FROM inventory_movements movement
    WHERE OLD.record_id IN (
      json_extract(movement.snapshot_json, '$.location_id'),
      json_extract(movement.snapshot_json, '$.from_location_id'),
      json_extract(movement.snapshot_json, '$.to_location_id')
    )
  )
  OR EXISTS (
    SELECT 1 FROM inventory_stocktake_revisions stocktake
    WHERE json_extract(stocktake.snapshot_json, '$.location_id') = OLD.record_id
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:inventory_location_referenced'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_location_effective_order BEFORE INSERT ON inventory_location_revisions
WHEN json_extract(NEW.snapshot_json, '$.effective_on') < coalesce((
  SELECT json_extract(snapshot_json, '$.effective_on') FROM inventory_location_revisions
  WHERE record_id = NEW.record_id ORDER BY revision DESC LIMIT 1
), '')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_location_effective_backward'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_location_close BEFORE INSERT ON inventory_location_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'closed' AND (
  EXISTS (
    SELECT 1 FROM inventory_entries
    WHERE location_id = NEW.record_id AND effective_on >= json_extract(NEW.snapshot_json, '$.effective_on')
  ) OR EXISTS (
    SELECT 1 FROM inventory_entries
    WHERE location_id = NEW.record_id
    GROUP BY item_id HAVING sum(quantity) != 0
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_location_not_empty'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_stocktake_location_known BEFORE INSERT ON inventory_stocktake_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM inventory_location_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.location_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_location_not_found'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_entry_location_active BEFORE INSERT ON inventory_entries
WHEN (
  SELECT json_extract(snapshot_json, '$.status') FROM inventory_location_revisions
  WHERE record_id = NEW.location_id AND json_extract(snapshot_json, '$.effective_on') <= NEW.effective_on
  ORDER BY revision DESC LIMIT 1
) IS NOT 'active'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_location_not_active'); END;
--> statement-breakpoint
DROP TRIGGER inventory_stocktake_lines;
--> statement-breakpoint
DROP TRIGGER inventory_entry_item;
--> statement-breakpoint
DROP TRIGGER inventory_entry_not_negative;
--> statement-breakpoint
CREATE TABLE inventory_item_revisions_next (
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
  CHECK (length(json_extract(snapshot_json, '$.offering.id')) = 36),
  CHECK (json_type(snapshot_json, '$.offering.revision') = 'integer' AND json_extract(snapshot_json, '$.offering.revision') >= 1),
  CHECK (typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 200),
  CHECK (json_type(snapshot_json, '$.code') = 'null' OR (typeof(json_extract(snapshot_json, '$.code')) = 'text' AND length(json_extract(snapshot_json, '$.code')) BETWEEN 1 AND 100)),
  CHECK (
    typeof(json_extract(snapshot_json, '$.unit')) = 'text'
    AND length(json_extract(snapshot_json, '$.unit')) BETWEEN 1 AND 30
    AND json_extract(snapshot_json, '$.unit') GLOB '[a-z]*'
    AND json_extract(snapshot_json, '$.unit') NOT GLOB '*[^a-z0-9_]*'
  ),
  CHECK (json_extract(snapshot_json, '$.negative_on_hand') IN ('reject', 'allow')),
  CHECK (json_type(snapshot_json, '$.valuation_method') = 'null' OR json_extract(snapshot_json, '$.valuation_method') IN ('moving_average', 'total_average')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'discontinued')),
  CHECK (typeof(json_extract(snapshot_json, '$.effective_on')) = 'text' AND length(json_extract(snapshot_json, '$.effective_on')) = 10),
  CHECK (json_type(snapshot_json, '$.reason') IS NULL OR (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000))
);
--> statement-breakpoint
INSERT INTO inventory_item_revisions_next (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM inventory_item_revisions;
--> statement-breakpoint
DROP TABLE inventory_item_revisions;
--> statement-breakpoint
ALTER TABLE inventory_item_revisions_next RENAME TO inventory_item_revisions;
--> statement-breakpoint
CREATE INDEX inventory_item_offering ON inventory_item_revisions(json_extract(snapshot_json, '$.offering.id'));
--> statement-breakpoint
CREATE TRIGGER inventory_item_revision_append BEFORE INSERT ON inventory_item_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM inventory_item_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_item_revision_no_update BEFORE UPDATE ON inventory_item_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_item_revision_no_delete BEFORE DELETE ON inventory_item_revisions
WHEN EXISTS (SELECT 1 FROM inventory_entries entry WHERE entry.item_id = OLD.record_id)
  OR EXISTS (
    SELECT 1 FROM inventory_movements movement, json_each(movement.snapshot_json, '$.lines') line
    WHERE json_extract(line.value, '$.item_id') = OLD.record_id
  )
  OR EXISTS (
    SELECT 1 FROM inventory_stocktake_revisions stocktake, json_each(stocktake.snapshot_json, '$.lines') line
    WHERE json_extract(line.value, '$.item_id') = OLD.record_id
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:inventory_item_referenced'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_item_revision_fixed BEFORE INSERT ON inventory_item_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM inventory_item_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.offering.id') IS json_extract(NEW.snapshot_json, '$.offering.id')
    AND json_extract(previous.snapshot_json, '$.unit') IS json_extract(NEW.snapshot_json, '$.unit')
    AND json_extract(previous.snapshot_json, '$.effective_on') <= json_extract(NEW.snapshot_json, '$.effective_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_item_identity_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_item_negative BEFORE INSERT ON inventory_item_revisions
WHEN json_extract(NEW.snapshot_json, '$.negative_on_hand') = 'reject' AND EXISTS (
  SELECT 1 FROM inventory_entries later
  WHERE later.item_id = NEW.record_id AND (
    SELECT sum(earlier.quantity) FROM inventory_entries earlier
    WHERE earlier.item_id = later.item_id AND earlier.location_id = later.location_id
      AND earlier.effective_on <= later.effective_on
  ) < 0
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_on_hand_negative'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_item_discontinued BEFORE INSERT ON inventory_item_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'discontinued' AND EXISTS (
  SELECT 1 FROM inventory_entries
  WHERE item_id = NEW.record_id AND kind = 'receipt'
    AND effective_on >= json_extract(NEW.snapshot_json, '$.effective_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_item_received_after_discontinued'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_stocktake_lines BEFORE INSERT ON inventory_stocktake_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE json_type(line.value, '$.counted_quantity') IS NOT 'integer'
    OR json_extract(line.value, '$.counted_quantity') < 0
    OR json_extract(line.value, '$.unit') IS NOT (
      SELECT json_extract(item.snapshot_json, '$.unit') FROM inventory_item_revisions item
      WHERE item.record_id = json_extract(line.value, '$.item_id') AND item.revision = 1
    )
) OR (
  SELECT count(DISTINCT json_extract(value, '$.item_id')) FROM json_each(NEW.snapshot_json, '$.lines')
) != json_array_length(NEW.snapshot_json, '$.lines')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_unit_mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_entry_item BEFORE INSERT ON inventory_entries
BEGIN
  SELECT raise(ABORT, 'catalog_revision_conflict:inventory_item_not_effective')
  WHERE NOT EXISTS (
    SELECT 1 FROM inventory_item_revisions
    WHERE record_id = NEW.item_id AND json_extract(snapshot_json, '$.effective_on') <= NEW.effective_on
  );
  SELECT raise(ABORT, 'catalog_revision_conflict:inventory_unit_mismatch')
  WHERE NEW.unit IS NOT (
    SELECT json_extract(snapshot_json, '$.unit') FROM inventory_item_revisions
    WHERE record_id = NEW.item_id AND revision = 1
  );
  SELECT raise(ABORT, 'catalog_revision_conflict:inventory_item_discontinued')
  WHERE NEW.kind = 'receipt' AND (
    SELECT json_extract(snapshot_json, '$.status') FROM inventory_item_revisions
    WHERE record_id = NEW.item_id AND json_extract(snapshot_json, '$.effective_on') <= NEW.effective_on
    ORDER BY revision DESC LIMIT 1
  ) IS NOT 'active';
END;
--> statement-breakpoint
CREATE TRIGGER inventory_entry_not_negative AFTER INSERT ON inventory_entries
WHEN (
  SELECT json_extract(snapshot_json, '$.negative_on_hand') FROM inventory_item_revisions
  WHERE record_id = NEW.item_id ORDER BY revision DESC LIMIT 1
) = 'reject' AND EXISTS (
  SELECT 1 FROM inventory_entries later
  WHERE later.item_id = NEW.item_id AND later.location_id = NEW.location_id
    AND later.effective_on >= NEW.effective_on
    AND (
      SELECT sum(earlier.quantity) FROM inventory_entries earlier
      WHERE earlier.item_id = NEW.item_id AND earlier.location_id = NEW.location_id
        AND earlier.effective_on <= later.effective_on
    ) < 0
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_on_hand_negative'); END;
