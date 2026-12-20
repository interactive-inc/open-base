CREATE TABLE fixed_asset_revisions (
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
  CHECK (
    json_extract(snapshot_json, '$.change.type') IN (
      'drafted', 'registered', 'correction_requested', 'corrected', 'disposal_requested', 'disposed', 'withdrawn'
    )
  ),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') IN ('drafted', 'registered')),
  CHECK (
    CASE json_extract(snapshot_json, '$.change.type')
      WHEN 'drafted' THEN json_extract(snapshot_json, '$.status') = 'pending'
      WHEN 'disposed' THEN json_extract(snapshot_json, '$.status') IN ('disposed', 'sold') AND json_extract(snapshot_json, '$.status') IS json_extract(snapshot_json, '$.disposal.kind')
      WHEN 'withdrawn' THEN json_extract(snapshot_json, '$.status') IN ('in_service', 'withdrawn')
      ELSE json_extract(snapshot_json, '$.status') = 'in_service'
    END
  ),
  CHECK (
    json_extract(snapshot_json, '$.pending') IS CASE json_extract(snapshot_json, '$.change.type')
      WHEN 'drafted' THEN 'register' WHEN 'correction_requested' THEN 'correct'
      WHEN 'disposal_requested' THEN 'dispose' ELSE NULL END
  ),
  CHECK ((json_type(snapshot_json, '$.correction') = 'object') = (json_extract(snapshot_json, '$.change.type') = 'correction_requested')),
  CHECK ((json_type(snapshot_json, '$.disposal') = 'object') = (json_extract(snapshot_json, '$.change.type') IN ('disposal_requested', 'disposed'))),
  CHECK ((json_type(snapshot_json, '$.disposal_result') = 'object') = (json_extract(snapshot_json, '$.change.type') = 'disposed')),
  CHECK (json_extract(snapshot_json, '$.change.type') != 'disposed' OR typeof(json_extract(snapshot_json, '$.change.application_number')) = 'integer'),
  CHECK (
    json_extract(snapshot_json, '$.change.type') NOT IN ('registered', 'corrected') OR (
      json_extract(snapshot_json, '$.basis.revision') IS revision
      AND json_extract(snapshot_json, '$.basis.application_number') IS json_extract(snapshot_json, '$.change.application_number')
    )
  ),
  CHECK (json_extract(snapshot_json, '$.method') IN ('straight_line', 'declining_balance', 'lump_sum', 'immediate', 'immediate_sme')),
  CHECK (
    (json_extract(snapshot_json, '$.method') IN ('straight_line', 'declining_balance'))
      = (typeof(json_extract(snapshot_json, '$.useful_life_years')) = 'integer')
  ),
  CHECK (
    json_extract(snapshot_json, '$.residual_yen') IS CASE WHEN json_extract(snapshot_json, '$.method') IN ('straight_line', 'declining_balance') THEN 1 ELSE 0 END
  ),
  CHECK (typeof(json_extract(snapshot_json, '$.acquisition_cost_yen')) = 'integer' AND json_extract(snapshot_json, '$.acquisition_cost_yen') > 0),
  CHECK (json_extract(snapshot_json, '$.acquired_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.service_started_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.acquired_on') <= json_extract(snapshot_json, '$.service_started_on')),
  CHECK (typeof(json_extract(snapshot_json, '$.location.municipality')) = 'text'),
  CHECK (typeof(json_extract(snapshot_json, '$.requested_by')) = 'text' AND length(json_extract(snapshot_json, '$.requested_by')) = 36),
  CHECK (
    json_type(snapshot_json, '$.disposal_result.catch_up') IS NOT 'object' OR (
      json_extract(snapshot_json, '$.disposal_result.catch_up.to_month') IS substr(json_extract(snapshot_json, '$.disposal.on'), 1, 7)
      AND json_extract(snapshot_json, '$.disposal_result.catch_up.accumulated_yen') IS json_extract(snapshot_json, '$.disposal_result.accumulated_yen')
    )
  )
);
--> statement-breakpoint
CREATE INDEX fixed_asset_status ON fixed_asset_revisions(json_extract(snapshot_json, '$.status'));
--> statement-breakpoint
CREATE TABLE fixed_asset_run_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision = 1),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS 0),
  CHECK (json_extract(snapshot_json, '$.through_month') GLOB '[12][0-9][0-9][0-9]-[01][0-9]'),
  CHECK (substr(json_extract(snapshot_json, '$.entry_date'), 1, 7) IS json_extract(snapshot_json, '$.through_month')),
  CHECK (
    substr(json_extract(snapshot_json, '$.fiscal_year.starts_on'), 1, 7) <= json_extract(snapshot_json, '$.through_month')
    AND json_extract(snapshot_json, '$.through_month') <= substr(json_extract(snapshot_json, '$.fiscal_year.ends_on'), 1, 7)
  ),
  CHECK (json_type(snapshot_json, '$.lines') = 'array' AND json_array_length(snapshot_json, '$.lines') BETWEEN 1 AND 200),
  CHECK (typeof(json_extract(snapshot_json, '$.total_yen')) = 'integer' AND json_extract(snapshot_json, '$.total_yen') >= 0)
);
--> statement-breakpoint
CREATE INDEX fixed_asset_run_month ON fixed_asset_run_revisions(json_extract(snapshot_json, '$.through_month'));
--> statement-breakpoint
CREATE TABLE fixed_asset_depreciations (
  fixed_asset_record_id TEXT NOT NULL CHECK (length(fixed_asset_record_id) = 36),
  to_month TEXT NOT NULL CHECK (to_month GLOB '[12][0-9][0-9][0-9]-[01][0-9]'),
  from_month TEXT NOT NULL CHECK (from_month GLOB '[12][0-9][0-9][0-9]-[01][0-9]'),
  fixed_asset_revision INTEGER NOT NULL CHECK (fixed_asset_revision > 0),
  source TEXT NOT NULL CHECK (source IN ('run', 'disposal')),
  source_record_id TEXT NOT NULL CHECK (length(source_record_id) = 36),
  source_revision INTEGER NOT NULL CHECK (source_revision > 0),
  method TEXT NOT NULL CHECK (method IN ('straight_line', 'declining_balance', 'lump_sum', 'immediate', 'immediate_sme')),
  fiscal_starts_on TEXT NOT NULL CHECK (fiscal_starts_on GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  fiscal_ends_on TEXT NOT NULL CHECK (fiscal_ends_on GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  amount_yen INTEGER NOT NULL CHECK (typeof(amount_yen) = 'integer' AND amount_yen >= 0),
  accumulated_yen INTEGER NOT NULL CHECK (typeof(accumulated_yen) = 'integer'),
  fy_accumulated_before_yen INTEGER NOT NULL CHECK (typeof(fy_accumulated_before_yen) = 'integer'),
  revised_base_yen INTEGER CHECK (revised_base_yen IS NULL OR (typeof(revised_base_yen) = 'integer' AND revised_base_yen > 0)),
  elapsed_months INTEGER CHECK (elapsed_months IS NULL OR (typeof(elapsed_months) = 'integer' AND elapsed_months >= 0)),
  book_after_yen INTEGER NOT NULL CHECK (typeof(book_after_yen) = 'integer'),
  cost_yen INTEGER NOT NULL CHECK (typeof(cost_yen) = 'integer' AND cost_yen > 0),
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (fixed_asset_record_id, to_month),
  FOREIGN KEY (fixed_asset_record_id, fixed_asset_revision) REFERENCES fixed_asset_revisions(record_id, revision) ON DELETE RESTRICT,
  CHECK (from_month <= to_month),
  CHECK (substr(fiscal_starts_on, 1, 7) <= from_month AND to_month <= substr(fiscal_ends_on, 1, 7)),
  CHECK (0 <= fy_accumulated_before_yen AND fy_accumulated_before_yen + amount_yen <= accumulated_yen),
  CHECK (book_after_yen = cost_yen - accumulated_yen AND book_after_yen >= 0)
);
--> statement-breakpoint
CREATE INDEX fixed_asset_depreciation_year ON fixed_asset_depreciations(fiscal_starts_on, method);
--> statement-breakpoint
CREATE TRIGGER fixed_asset_append BEFORE INSERT ON fixed_asset_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM fixed_asset_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_final BEFORE INSERT ON fixed_asset_revisions
WHEN EXISTS (
  SELECT 1 FROM fixed_asset_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') IN ('disposed', 'sold', 'withdrawn')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:fixed_asset_closed'); END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_transition BEFORE INSERT ON fixed_asset_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM fixed_asset_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND CASE json_extract(NEW.snapshot_json, '$.change.type')
      WHEN 'drafted' THEN json_extract(previous.snapshot_json, '$.status') = 'pending'
      WHEN 'registered' THEN json_extract(previous.snapshot_json, '$.status') = 'pending'
        AND json_remove(previous.snapshot_json, '$.id', '$.expected_revision', '$.correction', '$.disposal', '$.change', '$.reason', '$.status', '$.pending', '$.requested_by', '$.basis', '$.rule_version', '$.residual_yen', '$.disposal_result') = json_remove(NEW.snapshot_json, '$.id', '$.expected_revision', '$.correction', '$.disposal', '$.change', '$.reason', '$.status', '$.pending', '$.requested_by', '$.basis', '$.rule_version', '$.residual_yen', '$.disposal_result')
      WHEN 'correction_requested' THEN json_extract(previous.snapshot_json, '$.status') = 'in_service'
        AND json_type(previous.snapshot_json, '$.pending') = 'null'
        AND json_remove(previous.snapshot_json, '$.id', '$.expected_revision', '$.correction', '$.disposal', '$.change', '$.reason', '$.status', '$.pending', '$.requested_by', '$.basis', '$.rule_version', '$.residual_yen', '$.disposal_result') = json_remove(NEW.snapshot_json, '$.id', '$.expected_revision', '$.correction', '$.disposal', '$.change', '$.reason', '$.status', '$.pending', '$.requested_by', '$.basis', '$.rule_version', '$.residual_yen', '$.disposal_result')
      WHEN 'corrected' THEN json_extract(previous.snapshot_json, '$.status') = 'in_service' AND (
        json_type(previous.snapshot_json, '$.pending') = 'null' OR (
          json_extract(previous.snapshot_json, '$.pending') = 'correct'
          AND json_extract(previous.snapshot_json, '$.correction') = json_remove(NEW.snapshot_json, '$.id', '$.expected_revision', '$.correction', '$.disposal', '$.change', '$.reason', '$.status', '$.pending', '$.requested_by', '$.basis', '$.rule_version', '$.residual_yen', '$.disposal_result')
        )
      )
      WHEN 'disposal_requested' THEN json_extract(previous.snapshot_json, '$.status') = 'in_service'
        AND json_type(previous.snapshot_json, '$.pending') = 'null'
        AND json_remove(previous.snapshot_json, '$.id', '$.expected_revision', '$.correction', '$.disposal', '$.change', '$.reason', '$.status', '$.pending', '$.requested_by', '$.basis', '$.rule_version', '$.residual_yen', '$.disposal_result') = json_remove(NEW.snapshot_json, '$.id', '$.expected_revision', '$.correction', '$.disposal', '$.change', '$.reason', '$.status', '$.pending', '$.requested_by', '$.basis', '$.rule_version', '$.residual_yen', '$.disposal_result')
      WHEN 'disposed' THEN json_extract(previous.snapshot_json, '$.pending') = 'dispose'
        AND json_remove(previous.snapshot_json, '$.id', '$.expected_revision', '$.correction', '$.disposal', '$.change', '$.reason', '$.status', '$.pending', '$.requested_by', '$.basis', '$.rule_version', '$.residual_yen', '$.disposal_result') = json_remove(NEW.snapshot_json, '$.id', '$.expected_revision', '$.correction', '$.disposal', '$.change', '$.reason', '$.status', '$.pending', '$.requested_by', '$.basis', '$.rule_version', '$.residual_yen', '$.disposal_result')
        AND json_extract(previous.snapshot_json, '$.disposal') = json_extract(NEW.snapshot_json, '$.disposal')
      WHEN 'withdrawn' THEN json_type(previous.snapshot_json, '$.pending') != 'null'
        AND json_remove(previous.snapshot_json, '$.id', '$.expected_revision', '$.correction', '$.disposal', '$.change', '$.reason', '$.status', '$.pending', '$.requested_by', '$.basis', '$.rule_version', '$.residual_yen', '$.disposal_result') = json_remove(NEW.snapshot_json, '$.id', '$.expected_revision', '$.correction', '$.disposal', '$.change', '$.reason', '$.status', '$.pending', '$.requested_by', '$.basis', '$.rule_version', '$.residual_yen', '$.disposal_result')
      ELSE 0
    END
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:fixed_asset_transition'); END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_basis_fixed BEFORE INSERT ON fixed_asset_revisions
WHEN json_extract(NEW.snapshot_json, '$.change.type') IN ('correction_requested', 'corrected')
  AND EXISTS (SELECT 1 FROM fixed_asset_depreciations WHERE fixed_asset_record_id = NEW.record_id)
  AND EXISTS (
    SELECT 1 FROM fixed_asset_revisions previous, (
      SELECT CASE json_extract(NEW.snapshot_json, '$.change.type')
        WHEN 'correction_requested' THEN json_extract(NEW.snapshot_json, '$.correction')
        ELSE NEW.snapshot_json END AS value
    ) target
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1 AND (
      json_extract(previous.snapshot_json, '$.acquired_on') IS NOT json_extract(target.value, '$.acquired_on')
      OR json_extract(previous.snapshot_json, '$.service_started_on') IS NOT json_extract(target.value, '$.service_started_on')
      OR json_extract(previous.snapshot_json, '$.method') IS NOT json_extract(target.value, '$.method')
      OR json_extract(previous.snapshot_json, '$.opening') IS NOT json_extract(target.value, '$.opening')
    )
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:fixed_asset_basis_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_no_update BEFORE UPDATE ON fixed_asset_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_no_delete BEFORE DELETE ON fixed_asset_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_run_lines BEFORE INSERT ON fixed_asset_run_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE json_extract(line.value, '$.to_month') IS NOT json_extract(NEW.snapshot_json, '$.through_month')
    OR json_extract(line.value, '$.fiscal_year.starts_on') IS NOT json_extract(NEW.snapshot_json, '$.fiscal_year.starts_on')
    OR json_extract(line.value, '$.fiscal_year.ends_on') IS NOT json_extract(NEW.snapshot_json, '$.fiscal_year.ends_on')
    OR typeof(json_extract(line.value, '$.amount_yen')) != 'integer'
) OR (
  SELECT count(DISTINCT json_extract(value, '$.fixed_asset_id')) FROM json_each(NEW.snapshot_json, '$.lines')
) != json_array_length(NEW.snapshot_json, '$.lines') OR (
  SELECT coalesce(sum(json_extract(value, '$.amount_yen')), 0) FROM json_each(NEW.snapshot_json, '$.lines')
) IS NOT json_extract(NEW.snapshot_json, '$.total_yen')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:fixed_asset_run_lines'); END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_run_recorded AFTER INSERT ON fixed_asset_run_revisions
BEGIN
  INSERT INTO fixed_asset_depreciations (
    fixed_asset_record_id, to_month, from_month, fixed_asset_revision, source, source_record_id, source_revision,
    method, fiscal_starts_on, fiscal_ends_on, amount_yen, accumulated_yen, fy_accumulated_before_yen,
    revised_base_yen, elapsed_months, book_after_yen, cost_yen, recorded_at
  )
  SELECT
    json_extract(line.value, '$.fixed_asset_id'),
    json_extract(line.value, '$.to_month'),
    json_extract(line.value, '$.from_month'),
    json_extract(line.value, '$.fixed_asset_revision'),
    'run',
    NEW.record_id,
    NEW.revision,
    json_extract(line.value, '$.method'),
    json_extract(line.value, '$.fiscal_year.starts_on'),
    json_extract(line.value, '$.fiscal_year.ends_on'),
    json_extract(line.value, '$.amount_yen'),
    json_extract(line.value, '$.accumulated_yen'),
    json_extract(line.value, '$.fy_accumulated_before_yen'),
    json_extract(line.value, '$.revised_base_yen'),
    json_extract(line.value, '$.elapsed_months'),
    json_extract(line.value, '$.book_after_yen'),
    json_extract(line.value, '$.cost_yen'),
    NEW.recorded_at
  FROM json_each(NEW.snapshot_json, '$.lines') AS line;
END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_disposal_recorded AFTER INSERT ON fixed_asset_revisions
WHEN json_extract(NEW.snapshot_json, '$.change.type') = 'disposed'
  AND json_type(NEW.snapshot_json, '$.disposal_result.catch_up') = 'object'
BEGIN
  INSERT INTO fixed_asset_depreciations (
    fixed_asset_record_id, to_month, from_month, fixed_asset_revision, source, source_record_id, source_revision,
    method, fiscal_starts_on, fiscal_ends_on, amount_yen, accumulated_yen, fy_accumulated_before_yen,
    revised_base_yen, elapsed_months, book_after_yen, cost_yen, recorded_at
  )
  SELECT
    NEW.record_id,
    json_extract(line.value, '$.to_month'),
    json_extract(line.value, '$.from_month'),
    NEW.revision,
    'disposal',
    NEW.record_id,
    NEW.revision,
    json_extract(NEW.snapshot_json, '$.method'),
    json_extract(line.value, '$.fiscal_year.starts_on'),
    json_extract(line.value, '$.fiscal_year.ends_on'),
    json_extract(line.value, '$.amount_yen'),
    json_extract(line.value, '$.accumulated_yen'),
    json_extract(line.value, '$.fy_accumulated_before_yen'),
    json_extract(line.value, '$.revised_base_yen'),
    json_extract(line.value, '$.elapsed_months'),
    json_extract(line.value, '$.book_after_yen'),
    json_extract(line.value, '$.cost_yen'),
    NEW.recorded_at
  FROM (SELECT json_extract(NEW.snapshot_json, '$.disposal_result.catch_up') AS value) AS line;
END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_run_no_update BEFORE UPDATE ON fixed_asset_run_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_run_no_delete BEFORE DELETE ON fixed_asset_run_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_depreciation_current BEFORE INSERT ON fixed_asset_depreciations
WHEN NOT EXISTS (
  SELECT 1 FROM fixed_asset_revisions asset
  WHERE asset.record_id = NEW.fixed_asset_record_id AND asset.revision = NEW.fixed_asset_revision
    AND asset.revision = (SELECT max(revision) FROM fixed_asset_revisions WHERE record_id = NEW.fixed_asset_record_id)
    AND json_extract(asset.snapshot_json, '$.method') IS NEW.method
    AND json_extract(asset.snapshot_json, '$.acquisition_cost_yen') IS NEW.cost_yen
    AND (
      (NEW.source = 'disposal' AND json_extract(asset.snapshot_json, '$.change.type') = 'disposed')
      OR (NEW.source = 'run' AND (
        json_extract(asset.snapshot_json, '$.status') = 'in_service'
        OR (NEW.method = 'lump_sum' AND json_extract(asset.snapshot_json, '$.status') IN ('disposed', 'sold'))
      ))
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:fixed_asset_depreciation_stale'); END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_depreciation_continues BEFORE INSERT ON fixed_asset_depreciations
WHEN EXISTS (
  SELECT 1 FROM fixed_asset_depreciations
  WHERE fixed_asset_record_id = NEW.fixed_asset_record_id AND to_month >= NEW.from_month
) OR (
  EXISTS (SELECT 1 FROM fixed_asset_depreciations WHERE fixed_asset_record_id = NEW.fixed_asset_record_id)
  AND NOT EXISTS (
    SELECT 1 FROM fixed_asset_depreciations last
    WHERE last.fixed_asset_record_id = NEW.fixed_asset_record_id
      AND last.to_month = (
        SELECT max(to_month) FROM fixed_asset_depreciations WHERE fixed_asset_record_id = NEW.fixed_asset_record_id
      )
      AND NEW.accumulated_yen = last.accumulated_yen + NEW.amount_yen
      AND (
        strftime('%Y-%m', last.to_month || '-01', '+1 month') = NEW.from_month
        OR last.book_after_yen = CASE WHEN last.method IN ('straight_line', 'declining_balance') THEN 1 ELSE 0 END
      )
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:fixed_asset_depreciation_overlap'); END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_depreciation_no_update BEFORE UPDATE ON fixed_asset_depreciations
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER fixed_asset_depreciation_no_delete BEFORE DELETE ON fixed_asset_depreciations
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (
  SELECT 'fixed_asset:read' AS permission_key
  UNION ALL SELECT 'fixed_asset:write'
  UNION ALL SELECT 'fixed_asset:depreciate'
  UNION ALL SELECT 'fixed_asset:dispose'
)
WHERE key = 'company:root';
