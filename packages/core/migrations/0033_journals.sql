CREATE TABLE journal_account_revisions (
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
  CHECK (json_extract(snapshot_json, '$.category') IN ('asset', 'liability', 'equity', 'revenue', 'expense')),
  CHECK (typeof(json_extract(snapshot_json, '$.code')) = 'text'),
  CHECK (json_type(snapshot_json, '$.sub_accounts') = 'array'),
  CHECK ((json_extract(snapshot_json, '$.change.type') = 'voided') = (json_extract(snapshot_json, '$.status') = 'voided')),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.change.type') != 'registered'),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'registered')
);
--> statement-breakpoint
CREATE TABLE journal_entry_revisions (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('draft', 'posted', 'discarded')),
  CHECK ((json_extract(snapshot_json, '$.change.type') IN ('drafted', 'revised')) = (json_extract(snapshot_json, '$.status') = 'draft')),
  CHECK ((json_extract(snapshot_json, '$.change.type') = 'posted') = (json_extract(snapshot_json, '$.status') = 'posted')),
  CHECK ((json_extract(snapshot_json, '$.change.type') = 'discarded') = (json_extract(snapshot_json, '$.status') = 'discarded')),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.change.type') != 'drafted'),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'drafted'),
  CHECK (json_extract(snapshot_json, '$.status') != 'posted' OR typeof(json_extract(snapshot_json, '$.approval.application_number')) = 'integer'),
  CHECK (typeof(json_extract(snapshot_json, '$.total_minor')) = 'integer' AND json_extract(snapshot_json, '$.total_minor') > 0),
  CHECK (json_type(snapshot_json, '$.lines') = 'array' AND json_array_length(snapshot_json, '$.lines') BETWEEN 2 AND 1000),
  CHECK (json_extract(snapshot_json, '$.entry_date') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]')
);
--> statement-breakpoint
CREATE TABLE journal_period_revisions (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('open', 'closed')),
  CHECK (json_extract(snapshot_json, '$.pending') IS NULL OR json_extract(snapshot_json, '$.pending') IN ('close', 'reopen')),
  CHECK (json_extract(snapshot_json, '$.period.type') IN ('month', 'year')),
  CHECK (json_extract(snapshot_json, '$.starts_on') <= json_extract(snapshot_json, '$.ends_on')),
  CHECK (json_extract(snapshot_json, '$.change.type') NOT IN ('closed', 'reopened') OR typeof(json_extract(snapshot_json, '$.change.application_number')) = 'integer'),
  CHECK (json_extract(snapshot_json, '$.change.type') != 'closed' OR json_extract(snapshot_json, '$.status') = 'closed'),
  CHECK (json_extract(snapshot_json, '$.change.type') != 'reopened' OR json_extract(snapshot_json, '$.status') = 'open'),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.change.type') != 'close_requested' OR json_extract(snapshot_json, '$.status') = 'open'),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'close_requested')
);
--> statement-breakpoint
CREATE TABLE journal_postings (
  entry_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL,
  number INTEGER NOT NULL UNIQUE CHECK (number > 0),
  entry_date TEXT NOT NULL,
  total_minor INTEGER NOT NULL CHECK (total_minor > 0),
  counterparty_id TEXT,
  reverses_entry_id TEXT UNIQUE,
  replaces_entry_id TEXT,
  posted_at TEXT NOT NULL,
  FOREIGN KEY (entry_id, revision) REFERENCES journal_entry_revisions(record_id, revision),
  CHECK (reverses_entry_id IS NULL OR replaces_entry_id IS NULL)
);
--> statement-breakpoint
CREATE TABLE journal_lines (
  entry_id TEXT NOT NULL REFERENCES journal_postings(entry_id) ON DELETE RESTRICT,
  line_no INTEGER NOT NULL CHECK (line_no > 0),
  entry_date TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('debit', 'credit')),
  journal_account_code TEXT NOT NULL,
  sub_account_code TEXT,
  amount_minor INTEGER NOT NULL CHECK (typeof(amount_minor) = 'integer' AND amount_minor > 0),
  counterparty_id TEXT,
  PRIMARY KEY (entry_id, line_no)
);
--> statement-breakpoint
CREATE INDEX journal_account_code ON journal_account_revisions(json_extract(snapshot_json, '$.code'));
--> statement-breakpoint
CREATE INDEX journal_entry_date ON journal_entry_revisions(json_extract(snapshot_json, '$.entry_date'));
--> statement-breakpoint
CREATE INDEX journal_entry_source ON journal_entry_revisions(json_extract(snapshot_json, '$.source.record_id'));
--> statement-breakpoint
CREATE INDEX journal_period_key ON journal_period_revisions(json_extract(snapshot_json, '$.period_key'));
--> statement-breakpoint
CREATE INDEX journal_posting_date ON journal_postings(entry_date);
--> statement-breakpoint
CREATE INDEX journal_posting_counterparty ON journal_postings(counterparty_id);
--> statement-breakpoint
CREATE INDEX journal_line_account ON journal_lines(journal_account_code, entry_date);
--> statement-breakpoint
CREATE INDEX journal_line_date ON journal_lines(entry_date);
--> statement-breakpoint
CREATE TRIGGER journal_account_append BEFORE INSERT ON journal_account_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM journal_account_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER journal_account_fixed BEFORE INSERT ON journal_account_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM journal_account_revisions
  WHERE record_id = NEW.record_id AND revision = 1
    AND json_extract(snapshot_json, '$.code') = json_extract(NEW.snapshot_json, '$.code')
    AND json_extract(snapshot_json, '$.category') = json_extract(NEW.snapshot_json, '$.category')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:journal_account_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER journal_account_code_unique BEFORE INSERT ON journal_account_revisions
WHEN NEW.revision = 1 AND EXISTS (
  SELECT 1 FROM journal_account_revisions other
  WHERE other.record_id != NEW.record_id
    AND json_extract(other.snapshot_json, '$.code') = json_extract(NEW.snapshot_json, '$.code')
    AND other.revision = (SELECT max(revision) FROM journal_account_revisions WHERE record_id = other.record_id)
    AND json_extract(other.snapshot_json, '$.status') = 'active'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:journal_account_code_taken'); END;
--> statement-breakpoint
CREATE TRIGGER journal_account_voided_final BEFORE INSERT ON journal_account_revisions
WHEN EXISTS (
  SELECT 1 FROM journal_account_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'voided'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:journal_account_voided'); END;
--> statement-breakpoint
CREATE TRIGGER journal_account_in_use BEFORE INSERT ON journal_account_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'voided' AND EXISTS (
  SELECT 1 FROM journal_lines WHERE journal_account_code = json_extract(NEW.snapshot_json, '$.code')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:journal_account_in_use'); END;
--> statement-breakpoint
CREATE TRIGGER journal_account_no_update BEFORE UPDATE ON journal_account_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER journal_account_no_delete BEFORE DELETE ON journal_account_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER journal_entry_append BEFORE INSERT ON journal_entry_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM journal_entry_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER journal_entry_final BEFORE INSERT ON journal_entry_revisions
WHEN EXISTS (
  SELECT 1 FROM journal_entry_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') IN ('posted', 'discarded')
)
BEGIN SELECT raise(ABORT, 'journal_entry_final'); END;
--> statement-breakpoint
CREATE TRIGGER journal_entry_balanced BEFORE INSERT ON journal_entry_revisions
WHEN (
  SELECT coalesce(sum(CASE json_extract(value, '$.side') WHEN 'debit' THEN json_extract(value, '$.amount_minor') END), 0)
  FROM json_each(NEW.snapshot_json, '$.lines')
) IS NOT json_extract(NEW.snapshot_json, '$.total_minor') OR (
  SELECT coalesce(sum(CASE json_extract(value, '$.side') WHEN 'credit' THEN json_extract(value, '$.amount_minor') END), 0)
  FROM json_each(NEW.snapshot_json, '$.lines')
) IS NOT json_extract(NEW.snapshot_json, '$.total_minor') OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines')
  WHERE typeof(json_extract(value, '$.amount_minor')) != 'integer'
    OR json_extract(value, '$.amount_minor') <= 0
    OR json_extract(value, '$.side') NOT IN ('debit', 'credit')
    OR typeof(json_extract(value, '$.account_code')) != 'text'
)
BEGIN SELECT raise(ABORT, 'journal_entry_unbalanced'); END;
--> statement-breakpoint
CREATE TRIGGER journal_entry_fixed BEFORE INSERT ON journal_entry_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM journal_entry_revisions
  WHERE record_id = NEW.record_id AND revision = 1
    AND json_extract(snapshot_json, '$.source') IS json_extract(NEW.snapshot_json, '$.source')
    AND json_extract(snapshot_json, '$.corrects') IS json_extract(NEW.snapshot_json, '$.corrects')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:journal_entry_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER journal_entry_source_unique BEFORE INSERT ON journal_entry_revisions
WHEN NEW.revision = 1 AND json_extract(NEW.snapshot_json, '$.source') IS NOT NULL AND EXISTS (
  SELECT 1 FROM journal_entry_revisions other
  WHERE other.record_id != NEW.record_id
    AND json_extract(other.snapshot_json, '$.source.record_id') = json_extract(NEW.snapshot_json, '$.source.record_id')
    AND json_extract(other.snapshot_json, '$.source.context') = json_extract(NEW.snapshot_json, '$.source.context')
    AND other.revision = (SELECT max(revision) FROM journal_entry_revisions WHERE record_id = other.record_id)
    AND json_extract(other.snapshot_json, '$.status') != 'discarded'
)
BEGIN SELECT raise(ABORT, 'journal_source_taken'); END;
--> statement-breakpoint
CREATE TRIGGER journal_entry_period_closed BEFORE INSERT ON journal_entry_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'posted' AND EXISTS (
  SELECT 1 FROM journal_period_revisions p
  WHERE json_extract(p.snapshot_json, '$.starts_on') <= json_extract(NEW.snapshot_json, '$.entry_date')
    AND json_extract(p.snapshot_json, '$.ends_on') >= json_extract(NEW.snapshot_json, '$.entry_date')
    AND p.revision = (SELECT max(revision) FROM journal_period_revisions WHERE record_id = p.record_id)
    AND json_extract(p.snapshot_json, '$.status') = 'closed'
)
BEGIN SELECT raise(ABORT, 'journal_period_closed'); END;
--> statement-breakpoint
CREATE TRIGGER journal_entry_reversal BEFORE INSERT ON journal_entry_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'posted'
  AND json_extract(NEW.snapshot_json, '$.corrects.kind') = 'reversal'
  AND NOT EXISTS (
    SELECT 1 FROM journal_postings
    WHERE entry_id = json_extract(NEW.snapshot_json, '$.corrects.entry_id') AND reverses_entry_id IS NULL
  )
BEGIN SELECT raise(ABORT, 'journal_reversal_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER journal_entry_replacement BEFORE INSERT ON journal_entry_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'posted'
  AND json_extract(NEW.snapshot_json, '$.corrects.kind') = 'replacement'
  AND NOT EXISTS (
    SELECT 1 FROM journal_postings
    WHERE reverses_entry_id = json_extract(NEW.snapshot_json, '$.corrects.entry_id')
  )
BEGIN SELECT raise(ABORT, 'journal_replacement_unreversed'); END;
--> statement-breakpoint
CREATE TRIGGER journal_entry_posted AFTER INSERT ON journal_entry_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'posted'
BEGIN
  INSERT INTO journal_postings (entry_id, revision, number, entry_date, total_minor, counterparty_id, reverses_entry_id, replaces_entry_id, posted_at)
  VALUES (
    NEW.record_id,
    NEW.revision,
    (SELECT coalesce(max(number), 0) + 1 FROM journal_postings),
    json_extract(NEW.snapshot_json, '$.entry_date'),
    json_extract(NEW.snapshot_json, '$.total_minor'),
    json_extract(NEW.snapshot_json, '$.counterparty.id'),
    CASE json_extract(NEW.snapshot_json, '$.corrects.kind') WHEN 'reversal' THEN json_extract(NEW.snapshot_json, '$.corrects.entry_id') END,
    CASE json_extract(NEW.snapshot_json, '$.corrects.kind') WHEN 'replacement' THEN json_extract(NEW.snapshot_json, '$.corrects.entry_id') END,
    NEW.recorded_at
  );
  INSERT INTO journal_lines (entry_id, line_no, entry_date, side, journal_account_code, sub_account_code, amount_minor, counterparty_id)
  SELECT
    NEW.record_id,
    line.key + 1,
    json_extract(NEW.snapshot_json, '$.entry_date'),
    json_extract(line.value, '$.side'),
    json_extract(line.value, '$.account_code'),
    json_extract(line.value, '$.sub_account_code'),
    json_extract(line.value, '$.amount_minor'),
    json_extract(NEW.snapshot_json, '$.counterparty.id')
  FROM json_each(NEW.snapshot_json, '$.lines') AS line;
END;
--> statement-breakpoint
CREATE TRIGGER journal_entry_no_update BEFORE UPDATE ON journal_entry_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER journal_entry_no_delete BEFORE DELETE ON journal_entry_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER journal_posting_derived BEFORE INSERT ON journal_postings
WHEN NOT EXISTS (
  SELECT 1 FROM journal_entry_revisions
  WHERE record_id = NEW.entry_id AND revision = NEW.revision
    AND json_extract(snapshot_json, '$.status') = 'posted'
    AND json_extract(snapshot_json, '$.entry_date') = NEW.entry_date
    AND json_extract(snapshot_json, '$.total_minor') = NEW.total_minor
    AND recorded_at = NEW.posted_at
)
BEGIN SELECT raise(ABORT, 'journal_posting_derived'); END;
--> statement-breakpoint
CREATE TRIGGER journal_posting_no_update BEFORE UPDATE ON journal_postings
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER journal_posting_no_delete BEFORE DELETE ON journal_postings
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER journal_line_derived BEFORE INSERT ON journal_lines
WHEN NOT EXISTS (
  SELECT 1 FROM journal_postings p
  JOIN journal_entry_revisions r ON r.record_id = p.entry_id AND r.revision = p.revision
  WHERE p.entry_id = NEW.entry_id AND p.entry_date = NEW.entry_date
    AND p.counterparty_id IS NEW.counterparty_id
    AND json_extract(r.snapshot_json, '$.lines[' || (NEW.line_no - 1) || '].side') IS NEW.side
    AND json_extract(r.snapshot_json, '$.lines[' || (NEW.line_no - 1) || '].account_code') IS NEW.journal_account_code
    AND json_extract(r.snapshot_json, '$.lines[' || (NEW.line_no - 1) || '].sub_account_code') IS NEW.sub_account_code
    AND json_extract(r.snapshot_json, '$.lines[' || (NEW.line_no - 1) || '].amount_minor') IS NEW.amount_minor
)
BEGIN SELECT raise(ABORT, 'journal_line_derived'); END;
--> statement-breakpoint
CREATE TRIGGER journal_line_account BEFORE INSERT ON journal_lines
WHEN NOT EXISTS (
  SELECT 1 FROM journal_account_revisions a
  WHERE json_extract(a.snapshot_json, '$.code') = NEW.journal_account_code
    AND a.revision = (SELECT max(revision) FROM journal_account_revisions WHERE record_id = a.record_id)
    AND json_extract(a.snapshot_json, '$.status') = 'active'
    AND json_extract(a.snapshot_json, '$.valid_from') <= NEW.entry_date
    AND (json_extract(a.snapshot_json, '$.valid_until') IS NULL OR NEW.entry_date < json_extract(a.snapshot_json, '$.valid_until'))
    AND (NEW.sub_account_code IS NULL OR EXISTS (
      SELECT 1 FROM json_each(a.snapshot_json, '$.sub_accounts') sub
      WHERE json_extract(sub.value, '$.code') = NEW.sub_account_code
        AND json_extract(sub.value, '$.valid_from') <= NEW.entry_date
        AND (json_extract(sub.value, '$.valid_until') IS NULL OR NEW.entry_date < json_extract(sub.value, '$.valid_until'))
    ))
)
BEGIN SELECT raise(ABORT, 'journal_account_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER journal_line_no_update BEFORE UPDATE ON journal_lines
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER journal_line_no_delete BEFORE DELETE ON journal_lines
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER journal_period_append BEFORE INSERT ON journal_period_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM journal_period_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER journal_period_fixed BEFORE INSERT ON journal_period_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM journal_period_revisions
  WHERE record_id = NEW.record_id AND revision = 1
    AND json_extract(snapshot_json, '$.period_key') = json_extract(NEW.snapshot_json, '$.period_key')
    AND json_extract(snapshot_json, '$.starts_on') = json_extract(NEW.snapshot_json, '$.starts_on')
    AND json_extract(snapshot_json, '$.ends_on') = json_extract(NEW.snapshot_json, '$.ends_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:journal_period_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER journal_period_unique BEFORE INSERT ON journal_period_revisions
WHEN NEW.revision = 1 AND EXISTS (
  SELECT 1 FROM journal_period_revisions other
  WHERE other.record_id != NEW.record_id AND other.revision = 1
    AND (
      json_extract(other.snapshot_json, '$.period_key') = json_extract(NEW.snapshot_json, '$.period_key')
      OR (
        json_extract(other.snapshot_json, '$.period.type') = 'year'
        AND json_extract(NEW.snapshot_json, '$.period.type') = 'year'
        AND json_extract(other.snapshot_json, '$.starts_on') <= json_extract(NEW.snapshot_json, '$.ends_on')
        AND json_extract(other.snapshot_json, '$.ends_on') >= json_extract(NEW.snapshot_json, '$.starts_on')
      )
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:journal_period_taken'); END;
--> statement-breakpoint
CREATE TRIGGER journal_period_months_closed BEFORE INSERT ON journal_period_revisions
WHEN json_extract(NEW.snapshot_json, '$.period.type') = 'year'
  AND json_extract(NEW.snapshot_json, '$.status') = 'closed'
  AND (
    SELECT count(*) FROM journal_period_revisions month
    WHERE json_extract(month.snapshot_json, '$.period.type') = 'month'
      AND json_extract(month.snapshot_json, '$.starts_on') >= json_extract(NEW.snapshot_json, '$.starts_on')
      AND json_extract(month.snapshot_json, '$.ends_on') <= json_extract(NEW.snapshot_json, '$.ends_on')
      AND month.revision = (SELECT max(revision) FROM journal_period_revisions WHERE record_id = month.record_id)
      AND json_extract(month.snapshot_json, '$.status') = 'closed'
  ) IS NOT json_extract(NEW.snapshot_json, '$.month_count')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:journal_period_months_open'); END;
--> statement-breakpoint
CREATE TRIGGER journal_period_year_closed BEFORE INSERT ON journal_period_revisions
WHEN json_extract(NEW.snapshot_json, '$.period.type') = 'month'
  AND json_extract(NEW.snapshot_json, '$.status') = 'open'
  AND NEW.revision > 1
  AND EXISTS (
    SELECT 1 FROM journal_period_revisions year
    WHERE json_extract(year.snapshot_json, '$.period.type') = 'year'
      AND json_extract(year.snapshot_json, '$.starts_on') <= json_extract(NEW.snapshot_json, '$.starts_on')
      AND json_extract(year.snapshot_json, '$.ends_on') >= json_extract(NEW.snapshot_json, '$.ends_on')
      AND year.revision = (SELECT max(revision) FROM journal_period_revisions WHERE record_id = year.record_id)
      AND json_extract(year.snapshot_json, '$.status') = 'closed'
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:journal_period_year_closed'); END;
--> statement-breakpoint
CREATE TRIGGER journal_period_no_update BEFORE UPDATE ON journal_period_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER journal_period_no_delete BEFORE DELETE ON journal_period_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (
  SELECT 'journal:read' AS permission_key
  UNION ALL SELECT 'journal:write'
  UNION ALL SELECT 'journal:chart'
  UNION ALL SELECT 'journal:close'
)
WHERE key = 'company:root';
