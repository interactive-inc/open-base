-- 社外の組織と部署、社外の人物、それぞれへのメモ。版を追記するだけで、更新と削除は拒否する。
CREATE TABLE organization_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000),
  CHECK (typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 200),
  CHECK (json_type(snapshot_json, '$.aliases') = 'array' AND json_array_length(snapshot_json, '$.aliases') <= 20),
  CHECK (json_type(snapshot_json, '$.corporate_number') = 'null' OR (typeof(json_extract(snapshot_json, '$.corporate_number')) = 'text' AND length(json_extract(snapshot_json, '$.corporate_number')) = 13 AND json_extract(snapshot_json, '$.corporate_number') NOT GLOB '*[^0-9]*' AND json_extract(snapshot_json, '$.corporate_number') NOT GLOB '0*')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'inactive'))
);
--> statement-breakpoint
CREATE INDEX organization_corporate_number ON organization_revisions(json_extract(snapshot_json, '$.corporate_number'));
--> statement-breakpoint
CREATE TRIGGER organization_revision_append BEFORE INSERT ON organization_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM organization_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER organization_revision_no_update BEFORE UPDATE ON organization_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER organization_revision_no_delete BEFORE DELETE ON organization_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE organization_department_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000),
  CHECK (typeof(json_extract(snapshot_json, '$.organization_id')) = 'text' AND length(json_extract(snapshot_json, '$.organization_id')) = 36),
  CHECK (json_type(snapshot_json, '$.periods') = 'array' AND json_array_length(snapshot_json, '$.periods') BETWEEN 1 AND 100),
  CHECK (json_type(snapshot_json, '$.ending') = 'null' OR json_extract(snapshot_json, '$.ending.type') = 'closed' OR (json_extract(snapshot_json, '$.ending.type') = 'merged' AND typeof(json_extract(snapshot_json, '$.ending.into_id')) = 'text' AND json_extract(snapshot_json, '$.ending.into_id') IS NOT record_id))
);
--> statement-breakpoint
CREATE INDEX organization_department_organization ON organization_department_revisions(json_extract(snapshot_json, '$.organization_id'));
--> statement-breakpoint
CREATE TRIGGER organization_department_revision_append BEFORE INSERT ON organization_department_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM organization_department_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER organization_department_revision_no_update BEFORE UPDATE ON organization_department_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER organization_department_revision_no_delete BEFORE DELETE ON organization_department_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER organization_department_subject_fixed BEFORE INSERT ON organization_department_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM organization_department_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.organization_id') IS json_extract(NEW.snapshot_json, '$.organization_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:department_organization_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER organization_department_organization_known BEFORE INSERT ON organization_department_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM organization_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.organization_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_not_found'); END;
--> statement-breakpoint
CREATE TRIGGER organization_department_periods BEFORE INSERT ON organization_department_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.periods') period
  WHERE typeof(json_extract(period.value, '$.name')) != 'text'
    OR length(json_extract(period.value, '$.name')) NOT BETWEEN 1 AND 200
    OR json_extract(period.value, '$.starts_on') NOT GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'
    OR (json_type(period.value, '$.ends_on') != 'null' AND (
      json_extract(period.value, '$.ends_on') NOT GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'
      OR json_extract(period.value, '$.ends_on') <= json_extract(period.value, '$.starts_on')
    ))
    OR (json_type(period.value, '$.ends_on') = 'null' AND CAST(period.key AS INTEGER) != json_array_length(NEW.snapshot_json, '$.periods') - 1)
    OR (CAST(period.key AS INTEGER) > 0 AND json_extract(period.value, '$.starts_on') IS NOT json_extract(NEW.snapshot_json, '$.periods[' || (CAST(period.key AS INTEGER) - 1) || '].ends_on'))
    OR json_extract(period.value, '$.parent_id') IS NEW.record_id
) OR (json_type(NEW.snapshot_json, '$.ending') = 'null') != (json_type(NEW.snapshot_json, '$.periods[#-1].ends_on') = 'null')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:department_periods'); END;
--> statement-breakpoint
CREATE TRIGGER organization_department_same_organization BEFORE INSERT ON organization_department_revisions
WHEN EXISTS (
  SELECT 1 FROM (
    SELECT json_extract(period.value, '$.parent_id') AS department_ref
    FROM json_each(NEW.snapshot_json, '$.periods') period
    WHERE json_type(period.value, '$.parent_id') = 'text'
    UNION ALL
    SELECT json_extract(NEW.snapshot_json, '$.ending.into_id')
    WHERE json_extract(NEW.snapshot_json, '$.ending.type') = 'merged'
  ) linked
  WHERE NOT EXISTS (
    SELECT 1 FROM organization_department_revisions other
    WHERE other.record_id = linked.department_ref AND other.revision = 1
      AND json_extract(other.snapshot_json, '$.organization_id') IS json_extract(NEW.snapshot_json, '$.organization_id')
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:department_parent_outside_organization'); END;
--> statement-breakpoint
CREATE TABLE organization_note_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000),
  CHECK (typeof(json_extract(snapshot_json, '$.organization_id')) = 'text' AND length(json_extract(snapshot_json, '$.organization_id')) = 36),
  CHECK (json_type(snapshot_json, '$.department_id') = 'null' OR (typeof(json_extract(snapshot_json, '$.department_id')) = 'text' AND length(json_extract(snapshot_json, '$.department_id')) = 36)),
  CHECK (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 10000),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'retracted'))
);
--> statement-breakpoint
CREATE INDEX organization_note_organization ON organization_note_revisions(json_extract(snapshot_json, '$.organization_id'));
--> statement-breakpoint
CREATE TRIGGER organization_note_revision_append BEFORE INSERT ON organization_note_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM organization_note_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER organization_note_revision_no_update BEFORE UPDATE ON organization_note_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER organization_note_revision_no_delete BEFORE DELETE ON organization_note_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER organization_note_subject_fixed BEFORE INSERT ON organization_note_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM organization_note_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.organization_id') IS json_extract(NEW.snapshot_json, '$.organization_id')
    AND json_extract(first.snapshot_json, '$.department_id') IS json_extract(NEW.snapshot_json, '$.department_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_note_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER organization_note_final BEFORE INSERT ON organization_note_revisions
WHEN EXISTS (
  SELECT 1 FROM organization_note_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'retracted'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_note_retracted'); END;
--> statement-breakpoint
CREATE TRIGGER organization_note_subject_known BEFORE INSERT ON organization_note_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM organization_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.organization_id')
) OR (
  json_type(NEW.snapshot_json, '$.department_id') = 'text' AND NOT EXISTS (
    SELECT 1 FROM organization_department_revisions department
    WHERE department.record_id = json_extract(NEW.snapshot_json, '$.department_id') AND department.revision = 1
      AND json_extract(department.snapshot_json, '$.organization_id') IS json_extract(NEW.snapshot_json, '$.organization_id')
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_note_subject_unknown'); END;
--> statement-breakpoint
CREATE TABLE person_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000),
  CHECK (typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 200),
  CHECK (json_type(snapshot_json, '$.kana') = 'null' OR (typeof(json_extract(snapshot_json, '$.kana')) = 'text' AND length(json_extract(snapshot_json, '$.kana')) BETWEEN 1 AND 200)),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'inactive'))
);
--> statement-breakpoint
CREATE TRIGGER person_revision_append BEFORE INSERT ON person_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM person_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_no_update BEFORE UPDATE ON person_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_no_delete BEFORE DELETE ON person_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE person_note_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000),
  CHECK (typeof(json_extract(snapshot_json, '$.person_id')) = 'text' AND length(json_extract(snapshot_json, '$.person_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 10000),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'retracted'))
);
--> statement-breakpoint
CREATE INDEX person_note_person ON person_note_revisions(json_extract(snapshot_json, '$.person_id'));
--> statement-breakpoint
CREATE TRIGGER person_note_revision_append BEFORE INSERT ON person_note_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM person_note_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER person_note_revision_no_update BEFORE UPDATE ON person_note_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER person_note_revision_no_delete BEFORE DELETE ON person_note_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER person_note_subject_fixed BEFORE INSERT ON person_note_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM person_note_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.person_id') IS json_extract(NEW.snapshot_json, '$.person_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:person_note_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER person_note_final BEFORE INSERT ON person_note_revisions
WHEN EXISTS (
  SELECT 1 FROM person_note_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'retracted'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:person_note_retracted'); END;
--> statement-breakpoint
CREATE TRIGGER person_note_subject_known BEFORE INSERT ON person_note_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM person_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.person_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:person_note_subject_unknown'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["organization:read","organization:write","organization:note:read","organization:note:write","person:read","person:write","person:note:read","person:note:write"]') permission
WHERE role.key = 'company:root';
