-- 事故と漏えいの版、対応の経過、報告の要否の判定の版、報告と通知を送った記録を加える。
-- どれも追記だけで、更新と削除を拒む。影響を受けた記録は参照だけを持ち、個人データを写さない。
CREATE TABLE incident_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.title')) = 'text' AND length(json_extract(snapshot_json, '$.title')) BETWEEN 1 AND 200),
  CHECK (typeof(json_extract(snapshot_json, '$.summary')) = 'text' AND length(json_extract(snapshot_json, '$.summary')) BETWEEN 1 AND 3000),
  CHECK (json_extract(snapshot_json, '$.kind') IN ('leak', 'loss', 'damage', 'unauthorized_access', 'mis_sending', 'other')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('open', 'closed')),
  CHECK (typeof(json_extract(snapshot_json, '$.discovered_at')) = 'text'),
  CHECK (json_extract(snapshot_json, '$.discoverer.type') IN ('principal', 'text')),
  CHECK (json_type(snapshot_json, '$.assignee_employee_id') = 'null' OR length(json_extract(snapshot_json, '$.assignee_employee_id')) = 36),
  CHECK (json_type(snapshot_json, '$.affected_records') = 'array' AND json_array_length(snapshot_json, '$.affected_records') <= 200),
  CHECK (json_type(snapshot_json, '$.affected_people') = 'null' OR (
    json_type(snapshot_json, '$.affected_people.estimate') = 'integer'
    AND json_extract(snapshot_json, '$.affected_people.estimate') >= 0
    AND json_type(snapshot_json, '$.affected_people.basis') = 'text'
  )),
  CHECK (
    json_type(snapshot_json, '$.categories.special_care') IN ('true', 'false')
    AND json_type(snapshot_json, '$.categories.financial_damage') IN ('true', 'false')
    AND json_type(snapshot_json, '$.categories.unlawful_purpose') IN ('true', 'false')
    AND json_type(snapshot_json, '$.categories.over_thousand') IN ('true', 'false')
  ),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000)
);
--> statement-breakpoint
CREATE TRIGGER incident_revision_append BEFORE INSERT ON incident_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM incident_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER incident_revision_no_update BEFORE UPDATE ON incident_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER incident_revision_no_delete BEFORE DELETE ON incident_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER incident_first_open BEFORE INSERT ON incident_revisions
WHEN NEW.revision = 1 AND json_extract(NEW.snapshot_json, '$.status') IS NOT 'open'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:incident_status_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER incident_discovery_fixed BEFORE INSERT ON incident_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM incident_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.discovered_at') IS json_extract(NEW.snapshot_json, '$.discovered_at')
    AND json_extract(first.snapshot_json, '$.discoverer') IS json_extract(NEW.snapshot_json, '$.discoverer')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:incident_content_fixed'); END;
--> statement-breakpoint
CREATE TABLE incident_entries (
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
  CHECK (typeof(json_extract(snapshot_json, '$.incident_id')) = 'text' AND length(json_extract(snapshot_json, '$.incident_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.kind') IN ('investigation', 'containment', 'recovery', 'prevention')),
  CHECK (typeof(json_extract(snapshot_json, '$.occurred_at')) = 'text'),
  CHECK (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 5000),
  CHECK (json_type(snapshot_json, '$.evidence') = 'array' AND json_array_length(snapshot_json, '$.evidence') <= 50),
  CHECK (json_type(snapshot_json, '$.corrects_id') = 'null' OR length(json_extract(snapshot_json, '$.corrects_id')) = 36)
);
--> statement-breakpoint
CREATE INDEX incident_entry_incident ON incident_entries(json_extract(snapshot_json, '$.incident_id'));
--> statement-breakpoint
CREATE UNIQUE INDEX incident_entry_corrects ON incident_entries(json_extract(snapshot_json, '$.corrects_id'))
WHERE json_type(snapshot_json, '$.corrects_id') = 'text';
--> statement-breakpoint
CREATE TRIGGER incident_entry_no_update BEFORE UPDATE ON incident_entries
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER incident_entry_no_delete BEFORE DELETE ON incident_entries
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER incident_entry_open BEFORE INSERT ON incident_entries
WHEN coalesce((
  SELECT json_extract(snapshot_json, '$.status') FROM incident_revisions
  WHERE record_id = json_extract(NEW.snapshot_json, '$.incident_id')
  ORDER BY revision DESC LIMIT 1
), 'closed') = 'closed'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:incident_closed'); END;
--> statement-breakpoint
CREATE TRIGGER incident_entry_correction BEFORE INSERT ON incident_entries
WHEN json_type(NEW.snapshot_json, '$.corrects_id') IS 'text' AND NOT EXISTS (
  SELECT 1 FROM incident_entries corrected
  WHERE corrected.record_id = json_extract(NEW.snapshot_json, '$.corrects_id')
    AND json_extract(corrected.snapshot_json, '$.incident_id') IS json_extract(NEW.snapshot_json, '$.incident_id')
    AND json_extract(corrected.snapshot_json, '$.kind') IS json_extract(NEW.snapshot_json, '$.kind')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:incident_correction_invalid'); END;
--> statement-breakpoint
CREATE TABLE incident_judgment_revisions (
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
  CHECK (json_extract(snapshot_json, '$.incident_id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (json_type(snapshot_json, '$.incident_revision') = 'integer' AND json_extract(snapshot_json, '$.incident_revision') > 0),
  CHECK (json_extract(snapshot_json, '$.result') IN ('reportable', 'not_reportable')),
  CHECK (typeof(json_extract(snapshot_json, '$.judged_at')) = 'text'),
  CHECK (typeof(json_extract(snapshot_json, '$.facts')) = 'text' AND length(json_extract(snapshot_json, '$.facts')) BETWEEN 1 AND 5000),
  CHECK (json_type(snapshot_json, '$.evidence') = 'array' AND json_array_length(snapshot_json, '$.evidence') <= 50),
  -- 判定を後から変える版には理由が要る。
  CHECK (revision = 1 OR json_type(snapshot_json, '$.reason') = 'text')
);
--> statement-breakpoint
CREATE TRIGGER incident_judgment_revision_append BEFORE INSERT ON incident_judgment_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM incident_judgment_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER incident_judgment_revision_no_update BEFORE UPDATE ON incident_judgment_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER incident_judgment_revision_no_delete BEFORE DELETE ON incident_judgment_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER incident_judgment_current BEFORE INSERT ON incident_judgment_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM incident_revisions latest
  WHERE latest.record_id = NEW.record_id
    AND latest.revision = json_extract(NEW.snapshot_json, '$.incident_revision')
    AND latest.revision = (SELECT max(revision) FROM incident_revisions WHERE record_id = NEW.record_id)
    AND json_extract(latest.snapshot_json, '$.status') = 'open'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:incident_revision_stale'); END;
--> statement-breakpoint
CREATE TABLE incident_reports (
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
  CHECK (typeof(json_extract(snapshot_json, '$.incident_id')) = 'text' AND length(json_extract(snapshot_json, '$.incident_id')) = 36),
  CHECK (
    CASE json_extract(snapshot_json, '$.kind')
      WHEN 'preliminary_report' THEN json_extract(snapshot_json, '$.recipient.type') = 'regulator'
      WHEN 'final_report' THEN json_extract(snapshot_json, '$.recipient.type') = 'regulator'
      WHEN 'gdpr_notification' THEN json_extract(snapshot_json, '$.recipient.type') = 'regulator'
      WHEN 'person_notice' THEN json_extract(snapshot_json, '$.recipient.type') = 'affected_people'
      WHEN 'other' THEN json_extract(snapshot_json, '$.recipient.type') IN ('regulator', 'affected_people', 'other')
      ELSE 0
    END
  ),
  CHECK (json_extract(snapshot_json, '$.recipient.type') <> 'other' OR json_type(snapshot_json, '$.recipient.description') = 'text'),
  CHECK (typeof(json_extract(snapshot_json, '$.sent_at')) = 'text'),
  CHECK (json_extract(snapshot_json, '$.content.type') IN ('attachment', 'text_hash')),
  CHECK (length(json_extract(snapshot_json, '$.content.sha256')) = 64),
  CHECK (json_extract(snapshot_json, '$.content.type') <> 'attachment' OR length(json_extract(snapshot_json, '$.content.attachment_id')) = 36),
  CHECK (json_type(snapshot_json, '$.corrects_id') = 'null' OR length(json_extract(snapshot_json, '$.corrects_id')) = 36)
);
--> statement-breakpoint
CREATE INDEX incident_report_incident ON incident_reports(json_extract(snapshot_json, '$.incident_id'));
--> statement-breakpoint
CREATE UNIQUE INDEX incident_report_corrects ON incident_reports(json_extract(snapshot_json, '$.corrects_id'))
WHERE json_type(snapshot_json, '$.corrects_id') = 'text';
--> statement-breakpoint
CREATE TRIGGER incident_report_no_update BEFORE UPDATE ON incident_reports
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER incident_report_no_delete BEFORE DELETE ON incident_reports
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER incident_report_open BEFORE INSERT ON incident_reports
WHEN coalesce((
  SELECT json_extract(snapshot_json, '$.status') FROM incident_revisions
  WHERE record_id = json_extract(NEW.snapshot_json, '$.incident_id')
  ORDER BY revision DESC LIMIT 1
), 'closed') = 'closed'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:incident_closed'); END;
--> statement-breakpoint
CREATE TRIGGER incident_report_correction BEFORE INSERT ON incident_reports
WHEN json_type(NEW.snapshot_json, '$.corrects_id') IS 'text' AND NOT EXISTS (
  SELECT 1 FROM incident_reports corrected
  WHERE corrected.record_id = json_extract(NEW.snapshot_json, '$.corrects_id')
    AND json_extract(corrected.snapshot_json, '$.incident_id') IS json_extract(NEW.snapshot_json, '$.incident_id')
    AND json_extract(corrected.snapshot_json, '$.kind') IS json_extract(NEW.snapshot_json, '$.kind')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:incident_correction_invalid'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["incident:read","incident:write","incident:judge","incident:report"]') permission
WHERE role.key = 'company:root';
