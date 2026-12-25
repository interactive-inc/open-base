-- 請求書の明細と入金の消し込みの、件数の上限を外す。件数は業務の決まりではなく、大きさは要求の本文の上限で断る。
-- CHECKは後から変えられないので、参照し合う四つの表を子から順に消して作り直し、行を戻してから索引とtriggerを
-- 同じ名前と中身で作り直す。行を戻す間はtriggerが無いので、交付の番号と消し込みの写しは元の値のまま残る。
-- 請求済みの受注の行の確かめだけは、明細どうしを総当たりで比べるのをやめ、行の番号の集まりに含まれるかで比べる。
CREATE TABLE _stage_invoice_revisions AS SELECT * FROM invoice_revisions;
--> statement-breakpoint
CREATE TABLE _stage_invoice_issues AS SELECT * FROM invoice_issues;
--> statement-breakpoint
CREATE TABLE _stage_invoice_payment_revisions AS SELECT * FROM invoice_payment_revisions;
--> statement-breakpoint
CREATE TABLE _stage_invoice_allocations AS SELECT * FROM invoice_allocations;
--> statement-breakpoint
DROP TABLE invoice_allocations;
--> statement-breakpoint
DROP TABLE invoice_payment_revisions;
--> statement-breakpoint
DROP TABLE invoice_issues;
--> statement-breakpoint
DROP TABLE invoice_revisions;
--> statement-breakpoint
CREATE TABLE invoice_revisions (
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
  CHECK (json_extract(snapshot_json, '$.kind') IN ('invoice', 'return')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('draft', 'issued', 'voided', 'discarded')),
  CHECK ((json_extract(snapshot_json, '$.change.type') IN ('drafted', 'revised')) = (json_extract(snapshot_json, '$.status') = 'draft')),
  CHECK ((json_extract(snapshot_json, '$.change.type') = 'issued') = (json_extract(snapshot_json, '$.status') = 'issued')),
  CHECK ((json_extract(snapshot_json, '$.change.type') = 'voided') = (json_extract(snapshot_json, '$.status') = 'voided')),
  CHECK ((json_extract(snapshot_json, '$.change.type') = 'discarded') = (json_extract(snapshot_json, '$.status') = 'discarded')),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.change.type') != 'drafted'),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'drafted'),
  CHECK (json_extract(snapshot_json, '$.status') NOT IN ('issued', 'voided') OR typeof(json_extract(snapshot_json, '$.approval.application_number')) = 'integer'),
  CHECK (typeof(json_extract(snapshot_json, '$.total_minor')) = 'integer' AND json_extract(snapshot_json, '$.total_minor') > 0),
  CHECK (json_extract(snapshot_json, '$.total_minor') IS json_extract(snapshot_json, '$.tax_result.total_minor')),
  CHECK (json_type(snapshot_json, '$.lines') = 'array' AND json_array_length(snapshot_json, '$.lines') >= 1),
  CHECK (json_extract(snapshot_json, '$.issued_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (length(json_extract(snapshot_json, '$.issuer.registration_number')) = 14
    AND substr(json_extract(snapshot_json, '$.issuer.registration_number'), 1, 1) = 'T'
    AND substr(json_extract(snapshot_json, '$.issuer.registration_number'), 2) NOT GLOB '*[^0-9]*'),
  CHECK (typeof(json_extract(snapshot_json, '$.counterparty.id')) = 'text'),
  CHECK (json_extract(snapshot_json, '$.kind') = 'return' OR json_extract(snapshot_json, '$.due_on') >= json_extract(snapshot_json, '$.issued_on')),
  CHECK (json_extract(snapshot_json, '$.kind') = 'invoice' OR (typeof(json_extract(snapshot_json, '$.original.invoice_id')) = 'text' AND json_extract(snapshot_json, '$.due_on') IS NULL AND json_extract(snapshot_json, '$.basis') IS NULL))
);
--> statement-breakpoint
CREATE TABLE invoice_issues (
  invoice_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL,
  number INTEGER NOT NULL UNIQUE CHECK (number > 0),
  kind TEXT NOT NULL CHECK (kind IN ('invoice', 'return')),
  counterparty_id TEXT NOT NULL,
  original_invoice_id TEXT,
  issued_on TEXT NOT NULL,
  due_on TEXT,
  total_minor INTEGER NOT NULL CHECK (typeof(total_minor) = 'integer' AND total_minor > 0),
  issued_at TEXT NOT NULL,
  FOREIGN KEY (invoice_id, revision) REFERENCES invoice_revisions(record_id, revision),
  CHECK (kind = 'invoice' OR original_invoice_id IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE invoice_payment_revisions (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'voided')),
  CHECK ((json_extract(snapshot_json, '$.change.type') = 'voided') = (json_extract(snapshot_json, '$.status') = 'voided')),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.change.type') != 'recorded'),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'recorded'),
  CHECK (typeof(json_extract(snapshot_json, '$.amount_minor')) = 'integer' AND json_extract(snapshot_json, '$.amount_minor') > 0),
  CHECK (typeof(json_extract(snapshot_json, '$.counterparty.id')) = 'text'),
  CHECK (json_type(snapshot_json, '$.allocations') = 'array'),
  CHECK (json_extract(snapshot_json, '$.status') = 'active' OR json_array_length(snapshot_json, '$.allocations') = 0),
  CHECK (json_extract(snapshot_json, '$.received_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]')
);
--> statement-breakpoint
CREATE TABLE invoice_allocations (
  payment_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  invoice_id TEXT NOT NULL REFERENCES invoice_issues(invoice_id) ON DELETE RESTRICT,
  amount_minor INTEGER NOT NULL CHECK (typeof(amount_minor) = 'integer' AND amount_minor > 0),
  PRIMARY KEY (payment_id, revision, invoice_id),
  FOREIGN KEY (payment_id, revision) REFERENCES invoice_payment_revisions(record_id, revision)
);
--> statement-breakpoint
INSERT INTO invoice_revisions SELECT * FROM _stage_invoice_revisions;
--> statement-breakpoint
INSERT INTO invoice_issues SELECT * FROM _stage_invoice_issues;
--> statement-breakpoint
INSERT INTO invoice_payment_revisions SELECT * FROM _stage_invoice_payment_revisions;
--> statement-breakpoint
INSERT INTO invoice_allocations SELECT * FROM _stage_invoice_allocations;
--> statement-breakpoint
DROP TABLE _stage_invoice_revisions;
--> statement-breakpoint
DROP TABLE _stage_invoice_issues;
--> statement-breakpoint
DROP TABLE _stage_invoice_payment_revisions;
--> statement-breakpoint
DROP TABLE _stage_invoice_allocations;
--> statement-breakpoint
CREATE INDEX invoice_counterparty ON invoice_revisions(json_extract(snapshot_json, '$.counterparty.id'));
--> statement-breakpoint
CREATE INDEX invoice_original ON invoice_revisions(json_extract(snapshot_json, '$.original.invoice_id'));
--> statement-breakpoint
CREATE INDEX invoice_basis ON invoice_revisions(json_extract(snapshot_json, '$.basis.order_id'));
--> statement-breakpoint
CREATE INDEX invoice_issue_counterparty ON invoice_issues(counterparty_id, due_on);
--> statement-breakpoint
CREATE INDEX invoice_issue_original ON invoice_issues(original_invoice_id);
--> statement-breakpoint
CREATE INDEX invoice_payment_counterparty ON invoice_payment_revisions(json_extract(snapshot_json, '$.counterparty.id'));
--> statement-breakpoint
CREATE INDEX invoice_allocation_invoice ON invoice_allocations(invoice_id);
--> statement-breakpoint
CREATE TRIGGER invoice_append BEFORE INSERT ON invoice_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM invoice_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_final BEFORE INSERT ON invoice_revisions
WHEN EXISTS (
  SELECT 1 FROM invoice_revisions
  WHERE record_id = NEW.record_id AND (
    json_extract(snapshot_json, '$.status') IN ('voided', 'discarded')
    OR (json_extract(snapshot_json, '$.status') = 'issued' AND json_extract(NEW.snapshot_json, '$.status') != 'voided')
  )
)
BEGIN SELECT raise(ABORT, 'invoice_final'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_fixed BEFORE INSERT ON invoice_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM invoice_revisions
  WHERE record_id = NEW.record_id AND revision = 1
    AND json_extract(snapshot_json, '$.kind') = json_extract(NEW.snapshot_json, '$.kind')
    AND json_extract(snapshot_json, '$.original') IS json_extract(NEW.snapshot_json, '$.original')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:invoice_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_amounts BEFORE INSERT ON invoice_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines')
  WHERE typeof(json_extract(value, '$.amount_minor')) != 'integer'
    OR typeof(json_extract(value, '$.quantity')) != 'integer'
    OR typeof(json_extract(value, '$.unit_minor')) != 'integer'
    OR typeof(json_extract(value, '$.discount_minor')) != 'integer'
    OR json_extract(value, '$.amount_minor') < 0
    OR json_extract(value, '$.quantity') * json_extract(value, '$.unit_minor') - json_extract(value, '$.discount_minor') != json_extract(value, '$.amount_minor')
) OR (
  SELECT sum(json_extract(value, '$.amount_minor')) FROM json_each(NEW.snapshot_json, '$.lines')
) IS NOT json_extract(NEW.snapshot_json, CASE json_extract(NEW.snapshot_json, '$.price_basis') WHEN 'exclusive' THEN '$.tax_result.consideration_minor' ELSE '$.tax_result.total_minor' END)
  OR json_extract(NEW.snapshot_json, '$.tax_result.consideration_minor') + json_extract(NEW.snapshot_json, '$.tax_result.tax_minor') IS NOT json_extract(NEW.snapshot_json, '$.tax_result.total_minor')
  OR (
    SELECT sum(json_extract(value, '$.tax_minor')) FROM json_each(NEW.snapshot_json, '$.tax_result.groups')
  ) IS NOT json_extract(NEW.snapshot_json, '$.tax_result.tax_minor')
BEGIN SELECT raise(ABORT, 'invoice_amount_mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_return_original BEFORE INSERT ON invoice_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'issued'
  AND json_extract(NEW.snapshot_json, '$.kind') = 'return'
  AND NOT EXISTS (
    SELECT 1 FROM invoice_issues original
    JOIN invoice_revisions latest ON latest.record_id = original.invoice_id
    WHERE original.invoice_id = json_extract(NEW.snapshot_json, '$.original.invoice_id')
      AND original.kind = 'invoice'
      AND original.counterparty_id = json_extract(NEW.snapshot_json, '$.counterparty.id')
      AND latest.revision = (SELECT max(revision) FROM invoice_revisions WHERE record_id = original.invoice_id)
      AND json_extract(latest.snapshot_json, '$.status') = 'issued'
  )
BEGIN SELECT raise(ABORT, 'invoice_original_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_return_limit BEFORE INSERT ON invoice_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'issued'
  AND json_extract(NEW.snapshot_json, '$.kind') = 'return'
  AND json_extract(NEW.snapshot_json, '$.total_minor') + (
    SELECT coalesce(sum(other.total_minor), 0) FROM invoice_issues other
    JOIN invoice_revisions latest ON latest.record_id = other.invoice_id
    WHERE other.original_invoice_id = json_extract(NEW.snapshot_json, '$.original.invoice_id')
      AND other.kind = 'return'
      AND latest.revision = (SELECT max(revision) FROM invoice_revisions WHERE record_id = other.invoice_id)
      AND json_extract(latest.snapshot_json, '$.status') = 'issued'
  ) > (
    SELECT total_minor FROM invoice_issues
    WHERE invoice_id = json_extract(NEW.snapshot_json, '$.original.invoice_id')
  )
BEGIN SELECT raise(ABORT, 'invoice_return_exceeds'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_replacement BEFORE INSERT ON invoice_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'issued'
  AND json_extract(NEW.snapshot_json, '$.kind') = 'invoice'
  AND json_extract(NEW.snapshot_json, '$.original') IS NOT NULL
  AND (
    NOT EXISTS (
      SELECT 1 FROM invoice_issues original
      JOIN invoice_revisions latest ON latest.record_id = original.invoice_id
      WHERE original.invoice_id = json_extract(NEW.snapshot_json, '$.original.invoice_id')
        AND original.kind = 'invoice'
        AND original.counterparty_id = json_extract(NEW.snapshot_json, '$.counterparty.id')
        AND latest.revision = (SELECT max(revision) FROM invoice_revisions WHERE record_id = original.invoice_id)
        AND json_extract(latest.snapshot_json, '$.status') = 'voided'
    ) OR EXISTS (
      SELECT 1 FROM invoice_issues other
      JOIN invoice_revisions latest ON latest.record_id = other.invoice_id
      WHERE other.original_invoice_id = json_extract(NEW.snapshot_json, '$.original.invoice_id')
        AND other.kind = 'invoice'
        AND other.invoice_id != NEW.record_id
        AND latest.revision = (SELECT max(revision) FROM invoice_revisions WHERE record_id = other.invoice_id)
        AND json_extract(latest.snapshot_json, '$.status') = 'issued'
    )
  )
BEGIN SELECT raise(ABORT, 'invoice_replacement_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_void_settled BEFORE INSERT ON invoice_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'voided' AND (
  EXISTS (
    SELECT 1 FROM invoice_allocations a
    WHERE a.invoice_id = NEW.record_id
      AND a.revision = (SELECT max(revision) FROM invoice_payment_revisions WHERE record_id = a.payment_id)
  ) OR EXISTS (
    SELECT 1 FROM invoice_issues other
    JOIN invoice_revisions latest ON latest.record_id = other.invoice_id
    WHERE other.original_invoice_id = NEW.record_id
      AND other.kind = 'return'
      AND latest.revision = (SELECT max(revision) FROM invoice_revisions WHERE record_id = other.invoice_id)
      AND json_extract(latest.snapshot_json, '$.status') = 'issued'
  )
)
BEGIN SELECT raise(ABORT, 'invoice_void_unsettled'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_order_line_billed BEFORE INSERT ON invoice_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'issued'
  AND json_extract(NEW.snapshot_json, '$.basis.type') = 'order'
  AND EXISTS (
    SELECT 1 FROM invoice_revisions other
    JOIN json_each(other.snapshot_json, '$.lines') billed
    WHERE other.record_id != NEW.record_id
      AND json_extract(other.snapshot_json, '$.basis.order_id') = json_extract(NEW.snapshot_json, '$.basis.order_id')
      AND other.revision = (SELECT max(revision) FROM invoice_revisions WHERE record_id = other.record_id)
      AND json_extract(other.snapshot_json, '$.status') = 'issued'
      AND json_extract(billed.value, '$.order_line') IN (
        SELECT json_extract(value, '$.order_line') FROM json_each(NEW.snapshot_json, '$.lines')
      )
  )
BEGIN SELECT raise(ABORT, 'invoice_order_line_billed'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_contract_period_billed BEFORE INSERT ON invoice_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'issued'
  AND json_extract(NEW.snapshot_json, '$.basis.type') = 'contract'
  AND EXISTS (
    SELECT 1 FROM invoice_revisions other
    WHERE other.record_id != NEW.record_id
      AND json_extract(other.snapshot_json, '$.basis.contract_id') = json_extract(NEW.snapshot_json, '$.basis.contract_id')
      AND json_extract(other.snapshot_json, '$.basis.period.starts_on') <= json_extract(NEW.snapshot_json, '$.basis.period.ends_on')
      AND json_extract(other.snapshot_json, '$.basis.period.ends_on') >= json_extract(NEW.snapshot_json, '$.basis.period.starts_on')
      AND other.revision = (SELECT max(revision) FROM invoice_revisions WHERE record_id = other.record_id)
      AND json_extract(other.snapshot_json, '$.status') = 'issued'
  )
BEGIN SELECT raise(ABORT, 'invoice_contract_period_billed'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_issued AFTER INSERT ON invoice_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'issued'
BEGIN
  INSERT INTO invoice_issues (invoice_id, revision, number, kind, counterparty_id, original_invoice_id, issued_on, due_on, total_minor, issued_at)
  VALUES (
    NEW.record_id,
    NEW.revision,
    (SELECT coalesce(max(number), 0) + 1 FROM invoice_issues),
    json_extract(NEW.snapshot_json, '$.kind'),
    json_extract(NEW.snapshot_json, '$.counterparty.id'),
    json_extract(NEW.snapshot_json, '$.original.invoice_id'),
    json_extract(NEW.snapshot_json, '$.issued_on'),
    json_extract(NEW.snapshot_json, '$.due_on'),
    json_extract(NEW.snapshot_json, '$.total_minor'),
    NEW.recorded_at
  );
END;
--> statement-breakpoint
CREATE TRIGGER invoice_no_update BEFORE UPDATE ON invoice_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_no_delete BEFORE DELETE ON invoice_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_issue_derived BEFORE INSERT ON invoice_issues
WHEN NOT EXISTS (
  SELECT 1 FROM invoice_revisions
  WHERE record_id = NEW.invoice_id AND revision = NEW.revision
    AND json_extract(snapshot_json, '$.status') = 'issued'
    AND json_extract(snapshot_json, '$.kind') = NEW.kind
    AND json_extract(snapshot_json, '$.counterparty.id') = NEW.counterparty_id
    AND json_extract(snapshot_json, '$.original.invoice_id') IS NEW.original_invoice_id
    AND json_extract(snapshot_json, '$.issued_on') = NEW.issued_on
    AND json_extract(snapshot_json, '$.due_on') IS NEW.due_on
    AND json_extract(snapshot_json, '$.total_minor') = NEW.total_minor
    AND recorded_at = NEW.issued_at
)
BEGIN SELECT raise(ABORT, 'invoice_issue_derived'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_issue_no_update BEFORE UPDATE ON invoice_issues
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_issue_no_delete BEFORE DELETE ON invoice_issues
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_payment_append BEFORE INSERT ON invoice_payment_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM invoice_payment_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_payment_final BEFORE INSERT ON invoice_payment_revisions
WHEN EXISTS (
  SELECT 1 FROM invoice_payment_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'voided'
)
BEGIN SELECT raise(ABORT, 'invoice_payment_final'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_payment_fixed BEFORE INSERT ON invoice_payment_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM invoice_payment_revisions
  WHERE record_id = NEW.record_id AND revision = 1
    AND json_extract(snapshot_json, '$.counterparty') IS json_extract(NEW.snapshot_json, '$.counterparty')
    AND json_extract(snapshot_json, '$.received_on') IS json_extract(NEW.snapshot_json, '$.received_on')
    AND json_extract(snapshot_json, '$.amount_minor') IS json_extract(NEW.snapshot_json, '$.amount_minor')
    AND json_extract(snapshot_json, '$.method') IS json_extract(NEW.snapshot_json, '$.method')
    AND json_extract(snapshot_json, '$.reference') IS json_extract(NEW.snapshot_json, '$.reference')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:invoice_payment_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_payment_allocations BEFORE INSERT ON invoice_payment_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.allocations')
  WHERE typeof(json_extract(value, '$.amount_minor')) != 'integer'
    OR json_extract(value, '$.amount_minor') <= 0
    OR typeof(json_extract(value, '$.invoice_id')) != 'text'
) OR (
  SELECT count(DISTINCT json_extract(value, '$.invoice_id')) FROM json_each(NEW.snapshot_json, '$.allocations')
) != json_array_length(NEW.snapshot_json, '$.allocations')
  OR (
    SELECT coalesce(sum(json_extract(value, '$.amount_minor')), 0) FROM json_each(NEW.snapshot_json, '$.allocations')
  ) > json_extract(NEW.snapshot_json, '$.amount_minor')
  OR json_extract(NEW.snapshot_json, '$.allocated_minor') IS NOT (
    SELECT coalesce(sum(json_extract(value, '$.amount_minor')), 0) FROM json_each(NEW.snapshot_json, '$.allocations')
  )
BEGIN SELECT raise(ABORT, 'invoice_allocation_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_payment_targets BEFORE INSERT ON invoice_payment_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.allocations') allocation
  WHERE NOT EXISTS (
    SELECT 1 FROM invoice_issues target
    JOIN invoice_revisions latest ON latest.record_id = target.invoice_id
    WHERE target.invoice_id = json_extract(allocation.value, '$.invoice_id')
      AND target.kind = 'invoice'
      AND target.counterparty_id = json_extract(NEW.snapshot_json, '$.counterparty.id')
      AND latest.revision = (SELECT max(revision) FROM invoice_revisions WHERE record_id = target.invoice_id)
      AND json_extract(latest.snapshot_json, '$.status') = 'issued'
  )
)
BEGIN SELECT raise(ABORT, 'invoice_allocation_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_payment_outstanding BEFORE INSERT ON invoice_payment_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.allocations') allocation
  JOIN invoice_issues target ON target.invoice_id = json_extract(allocation.value, '$.invoice_id')
  WHERE json_extract(allocation.value, '$.amount_minor') + (
    SELECT coalesce(sum(other.amount_minor), 0) FROM invoice_allocations other
    WHERE other.invoice_id = target.invoice_id
      AND other.payment_id != NEW.record_id
      AND other.revision = (SELECT max(revision) FROM invoice_payment_revisions WHERE record_id = other.payment_id)
  ) > target.total_minor - (
    SELECT coalesce(sum(returned.total_minor), 0) FROM invoice_issues returned
    JOIN invoice_revisions latest ON latest.record_id = returned.invoice_id
    WHERE returned.original_invoice_id = target.invoice_id
      AND returned.kind = 'return'
      AND latest.revision = (SELECT max(revision) FROM invoice_revisions WHERE record_id = returned.invoice_id)
      AND json_extract(latest.snapshot_json, '$.status') = 'issued'
  )
)
BEGIN SELECT raise(ABORT, 'invoice_overallocated'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_payment_allocated AFTER INSERT ON invoice_payment_revisions
BEGIN
  INSERT INTO invoice_allocations (payment_id, revision, invoice_id, amount_minor)
  SELECT
    NEW.record_id,
    NEW.revision,
    json_extract(allocation.value, '$.invoice_id'),
    json_extract(allocation.value, '$.amount_minor')
  FROM json_each(NEW.snapshot_json, '$.allocations') AS allocation;
END;
--> statement-breakpoint
CREATE TRIGGER invoice_payment_no_update BEFORE UPDATE ON invoice_payment_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_payment_no_delete BEFORE DELETE ON invoice_payment_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_allocation_derived BEFORE INSERT ON invoice_allocations
WHEN NOT EXISTS (
  SELECT 1 FROM invoice_payment_revisions payment
  JOIN json_each(payment.snapshot_json, '$.allocations') allocation
  WHERE payment.record_id = NEW.payment_id AND payment.revision = NEW.revision
    AND json_extract(allocation.value, '$.invoice_id') = NEW.invoice_id
    AND json_extract(allocation.value, '$.amount_minor') = NEW.amount_minor
)
BEGIN SELECT raise(ABORT, 'invoice_allocation_derived'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_allocation_no_update BEFORE UPDATE ON invoice_allocations
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_allocation_no_delete BEFORE DELETE ON invoice_allocations
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_content_fixed BEFORE INSERT ON invoice_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') IN ('issued', 'voided', 'discarded') AND NOT EXISTS (
  SELECT 1 FROM invoice_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.status') = CASE json_extract(NEW.snapshot_json, '$.status') WHEN 'voided' THEN 'issued' ELSE 'draft' END
    AND json_extract(previous.snapshot_json, '$.counterparty') IS json_extract(NEW.snapshot_json, '$.counterparty')
    AND json_extract(previous.snapshot_json, '$.contact') IS json_extract(NEW.snapshot_json, '$.contact')
    AND json_extract(previous.snapshot_json, '$.basis') IS json_extract(NEW.snapshot_json, '$.basis')
    AND json_extract(previous.snapshot_json, '$.issued_on') IS json_extract(NEW.snapshot_json, '$.issued_on')
    AND json_extract(previous.snapshot_json, '$.due_on') IS json_extract(NEW.snapshot_json, '$.due_on')
    AND json_extract(previous.snapshot_json, '$.price_basis') IS json_extract(NEW.snapshot_json, '$.price_basis')
    AND json_extract(previous.snapshot_json, '$.lines') IS json_extract(NEW.snapshot_json, '$.lines')
    AND json_extract(previous.snapshot_json, '$.note') IS json_extract(NEW.snapshot_json, '$.note')
    AND json_extract(previous.snapshot_json, '$.issuer') IS json_extract(NEW.snapshot_json, '$.issuer')
    AND json_extract(previous.snapshot_json, '$.tax_result') IS json_extract(NEW.snapshot_json, '$.tax_result')
    AND json_extract(previous.snapshot_json, '$.total_minor') IS json_extract(NEW.snapshot_json, '$.total_minor')
)
BEGIN SELECT raise(ABORT, 'invoice_content_changed'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_contact_shape BEFORE INSERT ON invoice_revisions
WHEN json_type(NEW.snapshot_json, '$.contact') NOT IN ('null', 'object')
  OR (json_type(NEW.snapshot_json, '$.contact') = 'object' AND NOT (
    typeof(json_extract(NEW.snapshot_json, '$.contact.id')) = 'text'
    AND length(json_extract(NEW.snapshot_json, '$.contact.id')) = 36
    AND typeof(json_extract(NEW.snapshot_json, '$.contact.revision')) = 'integer'
    AND json_extract(NEW.snapshot_json, '$.contact.revision') > 0
  ))
BEGIN SELECT raise(ABORT, 'invoice_contact_invalid'); END;
