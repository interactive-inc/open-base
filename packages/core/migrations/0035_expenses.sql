CREATE TABLE expense_revisions (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('draft', 'approved', 'reimbursed', 'voided', 'discarded')),
  CHECK ((json_extract(snapshot_json, '$.change.type') IN ('drafted', 'revised')) = (json_extract(snapshot_json, '$.status') = 'draft')),
  CHECK ((json_extract(snapshot_json, '$.change.type') = 'approved') = (json_extract(snapshot_json, '$.status') = 'approved')),
  CHECK ((json_extract(snapshot_json, '$.change.type') = 'reimbursed') = (json_extract(snapshot_json, '$.status') = 'reimbursed')),
  CHECK ((json_extract(snapshot_json, '$.change.type') = 'voided') = (json_extract(snapshot_json, '$.status') = 'voided')),
  CHECK ((json_extract(snapshot_json, '$.change.type') = 'discarded') = (json_extract(snapshot_json, '$.status') = 'discarded')),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.change.type') != 'drafted'),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'drafted'),
  CHECK (json_extract(snapshot_json, '$.status') NOT IN ('approved', 'reimbursed', 'voided') OR typeof(json_extract(snapshot_json, '$.approval.application_number')) = 'integer'),
  CHECK (json_extract(snapshot_json, '$.status') != 'voided' OR typeof(json_extract(snapshot_json, '$.voiding.application_number')) = 'integer'),
  CHECK (json_extract(snapshot_json, '$.status') != 'reimbursed' OR json_extract(snapshot_json, '$.change.reimbursed_on') >= json_extract(snapshot_json, '$.spent_on')),
  CHECK (typeof(json_extract(snapshot_json, '$.total_minor')) = 'integer' AND json_extract(snapshot_json, '$.total_minor') > 0),
  CHECK (json_extract(snapshot_json, '$.total_minor') IS json_extract(snapshot_json, '$.tax_result.total_minor')),
  CHECK (json_extract(snapshot_json, '$.tax_result.price_basis') = 'inclusive'),
  CHECK (json_type(snapshot_json, '$.lines') = 'array' AND json_array_length(snapshot_json, '$.lines') BETWEEN 1 AND 20),
  CHECK (json_type(snapshot_json, '$.evidence') = 'array' AND json_array_length(snapshot_json, '$.evidence') BETWEEN 1 AND 10),
  CHECK (json_type(snapshot_json, '$.inputs') = 'array' AND json_array_length(snapshot_json, '$.inputs') = json_array_length(snapshot_json, '$.evidence')),
  CHECK (json_extract(snapshot_json, '$.spent_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (typeof(json_extract(snapshot_json, '$.claimant.account_id')) = 'text'),
  CHECK (typeof(json_extract(snapshot_json, '$.claimant.employee_id')) = 'text'),
  CHECK ((json_extract(snapshot_json, '$.supplier.status') = 'registered') = (json_extract(snapshot_json, '$.supplier.registration_number') IS NOT NULL)),
  CHECK (json_extract(snapshot_json, '$.supplier.registration_number') IS json_extract(snapshot_json, '$.payee.registration_number')),
  CHECK (json_extract(snapshot_json, '$.payee.registration_number') IS NULL OR (
    length(json_extract(snapshot_json, '$.payee.registration_number')) = 14
    AND substr(json_extract(snapshot_json, '$.payee.registration_number'), 1, 1) = 'T'
    AND substr(json_extract(snapshot_json, '$.payee.registration_number'), 2) NOT GLOB '*[^0-9]*'))
);
--> statement-breakpoint
CREATE TABLE expense_receipts (
  sha256 TEXT PRIMARY KEY NOT NULL CHECK (length(sha256) = 64),
  expense_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  attachment_id TEXT NOT NULL,
  held_at TEXT NOT NULL,
  FOREIGN KEY (expense_id, revision) REFERENCES expense_revisions(record_id, revision)
);
--> statement-breakpoint
CREATE INDEX expense_claimant ON expense_revisions(json_extract(snapshot_json, '$.claimant.account_id'));
--> statement-breakpoint
CREATE INDEX expense_payee ON expense_revisions(json_extract(snapshot_json, '$.payee.counterparty.id'));
--> statement-breakpoint
CREATE INDEX expense_spent_on ON expense_revisions(json_extract(snapshot_json, '$.spent_on'));
--> statement-breakpoint
CREATE INDEX expense_corrects ON expense_revisions(json_extract(snapshot_json, '$.corrects.expense_id'));
--> statement-breakpoint
CREATE INDEX expense_receipt_expense ON expense_receipts(expense_id);
--> statement-breakpoint
CREATE TRIGGER expense_append BEFORE INSERT ON expense_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM expense_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER expense_final BEFORE INSERT ON expense_revisions
WHEN EXISTS (
  SELECT 1 FROM expense_revisions
  WHERE record_id = NEW.record_id AND (
    json_extract(snapshot_json, '$.status') IN ('reimbursed', 'voided', 'discarded')
    OR (json_extract(snapshot_json, '$.status') = 'approved' AND json_extract(NEW.snapshot_json, '$.status') NOT IN ('reimbursed', 'voided'))
  )
)
BEGIN SELECT raise(ABORT, 'expense_final'); END;
--> statement-breakpoint
CREATE TRIGGER expense_fixed BEFORE INSERT ON expense_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM expense_revisions
  WHERE record_id = NEW.record_id AND revision = 1
    AND json_extract(snapshot_json, '$.claimant') IS json_extract(NEW.snapshot_json, '$.claimant')
    AND json_extract(snapshot_json, '$.corrects') IS json_extract(NEW.snapshot_json, '$.corrects')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:expense_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER expense_claimant_only BEFORE INSERT ON expense_revisions
WHEN json_extract(NEW.snapshot_json, '$.change.type') IN ('drafted', 'revised')
  AND NEW.actor_account_id IS NOT json_extract(NEW.snapshot_json, '$.claimant.account_id')
BEGIN SELECT raise(ABORT, 'expense_claimant_only'); END;
--> statement-breakpoint
CREATE TRIGGER expense_self_settlement BEFORE INSERT ON expense_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'reimbursed'
  AND NEW.actor_account_id = json_extract(NEW.snapshot_json, '$.claimant.account_id')
BEGIN SELECT raise(ABORT, 'expense_self_settlement'); END;
--> statement-breakpoint
CREATE TRIGGER expense_content_fixed BEFORE INSERT ON expense_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') != 'draft' AND NOT EXISTS (
  SELECT 1 FROM expense_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.status') = CASE WHEN json_extract(NEW.snapshot_json, '$.status') IN ('reimbursed', 'voided') THEN 'approved' ELSE 'draft' END
    AND json_extract(previous.snapshot_json, '$.spent_on') IS json_extract(NEW.snapshot_json, '$.spent_on')
    AND json_extract(previous.snapshot_json, '$.payee') IS json_extract(NEW.snapshot_json, '$.payee')
    AND json_extract(previous.snapshot_json, '$.purpose') IS json_extract(NEW.snapshot_json, '$.purpose')
    AND json_extract(previous.snapshot_json, '$.account_code') IS json_extract(NEW.snapshot_json, '$.account_code')
    AND json_extract(previous.snapshot_json, '$.lines') IS json_extract(NEW.snapshot_json, '$.lines')
    AND json_extract(previous.snapshot_json, '$.evidence') IS json_extract(NEW.snapshot_json, '$.evidence')
    AND json_extract(previous.snapshot_json, '$.inputs') IS json_extract(NEW.snapshot_json, '$.inputs')
    AND json_extract(previous.snapshot_json, '$.note') IS json_extract(NEW.snapshot_json, '$.note')
    AND json_extract(previous.snapshot_json, '$.supplier') IS json_extract(NEW.snapshot_json, '$.supplier')
    AND json_extract(previous.snapshot_json, '$.tax_result') IS json_extract(NEW.snapshot_json, '$.tax_result')
    AND json_extract(previous.snapshot_json, '$.deductions') IS json_extract(NEW.snapshot_json, '$.deductions')
    AND json_extract(previous.snapshot_json, '$.tax_period') IS json_extract(NEW.snapshot_json, '$.tax_period')
    AND json_extract(previous.snapshot_json, '$.total_minor') IS json_extract(NEW.snapshot_json, '$.total_minor')
)
BEGIN SELECT raise(ABORT, 'expense_content_changed'); END;
--> statement-breakpoint
CREATE TRIGGER expense_evidence_kept BEFORE INSERT ON expense_revisions
WHEN NEW.revision > 1 AND EXISTS (
  SELECT 1 FROM expense_revisions previous
  JOIN json_each(previous.snapshot_json, '$.evidence') item
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND (
      json_extract(NEW.snapshot_json, '$.evidence[' || item.key || ']') IS NOT item.value
      OR json_extract(NEW.snapshot_json, '$.inputs[' || item.key || ']') IS NOT json_extract(previous.snapshot_json, '$.inputs[' || item.key || ']')
    )
)
BEGIN SELECT raise(ABORT, 'expense_evidence_removed'); END;
--> statement-breakpoint
CREATE TRIGGER expense_evidence_distinct BEFORE INSERT ON expense_revisions
WHEN (
  SELECT count(DISTINCT json_extract(value, '$.sha256')) FROM json_each(NEW.snapshot_json, '$.evidence')
) != json_array_length(NEW.snapshot_json, '$.evidence')
  OR (
    SELECT count(DISTINCT json_extract(value, '$.attachment_id')) FROM json_each(NEW.snapshot_json, '$.evidence')
  ) != json_array_length(NEW.snapshot_json, '$.evidence')
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.evidence') item
    JOIN json_each(NEW.snapshot_json, '$.inputs') input ON input.key = item.key
    WHERE json_extract(item.value, '$.received_on') > json_extract(input.value, '$.attached_on')
      OR typeof(json_extract(input.value, '$.input_days')) != 'integer'
      OR json_extract(input.value, '$.input_days') < 0
  )
BEGIN SELECT raise(ABORT, 'expense_evidence_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER expense_amounts BEFORE INSERT ON expense_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines')
  WHERE typeof(json_extract(value, '$.amount_minor')) != 'integer'
    OR json_extract(value, '$.amount_minor') <= 0
    OR typeof(json_extract(value, '$.stated_tax_minor')) NOT IN ('integer', 'null')
) OR (
  SELECT sum(json_extract(value, '$.amount_minor')) FROM json_each(NEW.snapshot_json, '$.lines')
) IS NOT json_extract(NEW.snapshot_json, '$.total_minor')
  OR json_extract(NEW.snapshot_json, '$.tax_result.consideration_minor') + json_extract(NEW.snapshot_json, '$.tax_result.tax_minor') IS NOT json_extract(NEW.snapshot_json, '$.tax_result.total_minor')
  OR (
    SELECT sum(json_extract(value, '$.tax_minor')) FROM json_each(NEW.snapshot_json, '$.tax_result.groups')
  ) IS NOT json_extract(NEW.snapshot_json, '$.tax_result.tax_minor')
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.deductions') deduction
    WHERE (
      SELECT sum(json_extract(portion.value, '$.inclusive_minor')) FROM json_each(deduction.value, '$.portions') portion
    ) IS NOT json_extract(NEW.snapshot_json, '$.tax_result.groups[' || json_extract(deduction.value, '$.group') || '].total_minor')
  )
BEGIN SELECT raise(ABORT, 'expense_amount_mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER expense_receipt_claimed BEFORE INSERT ON expense_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') NOT IN ('voided', 'discarded') AND EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.evidence') item
  JOIN expense_receipts held ON held.sha256 = json_extract(item.value, '$.sha256')
  WHERE held.expense_id != NEW.record_id
)
BEGIN SELECT raise(ABORT, 'expense_receipt_claimed'); END;
--> statement-breakpoint
CREATE TRIGGER expense_correction BEFORE INSERT ON expense_revisions
WHEN NEW.revision = 1 AND json_extract(NEW.snapshot_json, '$.corrects') IS NOT NULL AND (
  NOT EXISTS (
    SELECT 1 FROM expense_revisions original
    WHERE original.record_id = json_extract(NEW.snapshot_json, '$.corrects.expense_id')
      AND original.revision = (SELECT max(revision) FROM expense_revisions WHERE record_id = original.record_id)
      AND json_extract(original.snapshot_json, '$.status') = 'voided'
      AND json_extract(original.snapshot_json, '$.claimant.account_id') = json_extract(NEW.snapshot_json, '$.claimant.account_id')
  ) OR EXISTS (
    SELECT 1 FROM expense_revisions other
    WHERE json_extract(other.snapshot_json, '$.corrects.expense_id') = json_extract(NEW.snapshot_json, '$.corrects.expense_id')
      AND other.record_id != NEW.record_id
      AND other.revision = (SELECT max(revision) FROM expense_revisions WHERE record_id = other.record_id)
      AND json_extract(other.snapshot_json, '$.status') NOT IN ('voided', 'discarded')
  )
)
BEGIN SELECT raise(ABORT, 'expense_correction_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER expense_hold AFTER INSERT ON expense_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') NOT IN ('voided', 'discarded')
BEGIN
  INSERT INTO expense_receipts (sha256, expense_id, revision, attachment_id, held_at)
  SELECT
    json_extract(item.value, '$.sha256'),
    NEW.record_id,
    NEW.revision,
    json_extract(item.value, '$.attachment_id'),
    NEW.recorded_at
  FROM json_each(NEW.snapshot_json, '$.evidence') AS item
  WHERE NOT EXISTS (
    SELECT 1 FROM expense_receipts held
    WHERE held.sha256 = json_extract(item.value, '$.sha256') AND held.expense_id = NEW.record_id
  );
END;
--> statement-breakpoint
CREATE TRIGGER expense_release AFTER INSERT ON expense_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') IN ('voided', 'discarded')
BEGIN
  DELETE FROM expense_receipts WHERE expense_id = NEW.record_id;
END;
--> statement-breakpoint
CREATE TRIGGER expense_no_update BEFORE UPDATE ON expense_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER expense_no_delete BEFORE DELETE ON expense_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER expense_receipt_derived BEFORE INSERT ON expense_receipts
WHEN NOT EXISTS (
  SELECT 1 FROM expense_revisions source
  JOIN json_each(source.snapshot_json, '$.evidence') item
  WHERE source.record_id = NEW.expense_id AND source.revision = NEW.revision
    AND source.recorded_at = NEW.held_at
    AND json_extract(source.snapshot_json, '$.status') NOT IN ('voided', 'discarded')
    AND json_extract(item.value, '$.sha256') = NEW.sha256
    AND json_extract(item.value, '$.attachment_id') = NEW.attachment_id
)
BEGIN SELECT raise(ABORT, 'expense_receipt_derived'); END;
--> statement-breakpoint
CREATE TRIGGER expense_receipt_retained BEFORE DELETE ON expense_receipts
WHEN NOT EXISTS (
  SELECT 1 FROM expense_revisions latest
  WHERE latest.record_id = OLD.expense_id
    AND latest.revision = (SELECT max(revision) FROM expense_revisions WHERE record_id = OLD.expense_id)
    AND json_extract(latest.snapshot_json, '$.status') IN ('voided', 'discarded')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER expense_receipt_no_update BEFORE UPDATE ON expense_receipts
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (
  SELECT 'expense:read' AS permission_key
  UNION ALL SELECT 'expense:write'
  UNION ALL SELECT 'expense:audit'
  UNION ALL SELECT 'expense:settle'
)
WHERE key = 'company:root';
