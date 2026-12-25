-- 組織どうしの関係。団体の会員と、親会社か本社を、始まりと終わりの日で持つ。二つの組織と種類は最初の版から変えない。
CREATE TABLE organization_relation_revisions (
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
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1)
);
--> statement-breakpoint
CREATE INDEX organization_relation_from ON organization_relation_revisions(json_extract(snapshot_json, '$.from_organization_id'), json_extract(snapshot_json, '$.to_organization_id'));
--> statement-breakpoint
CREATE INDEX organization_relation_to ON organization_relation_revisions(json_extract(snapshot_json, '$.to_organization_id'));
--> statement-breakpoint
CREATE TRIGGER organization_relation_append BEFORE INSERT ON organization_relation_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM organization_relation_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER organization_relation_no_update BEFORE UPDATE ON organization_relation_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER organization_relation_organizations_known BEFORE INSERT ON organization_relation_revisions
WHEN NOT EXISTS (SELECT 1 FROM organization_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.from_organization_id'))
  OR NOT EXISTS (SELECT 1 FROM organization_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.to_organization_id'))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_not_found'); END;
--> statement-breakpoint
-- 同じ組と種類の関係は、最新の版の期間が重ならない。同時に届いた二つの最初の版も、後の方をここで断る。
CREATE TRIGGER organization_relation_no_overlap BEFORE INSERT ON organization_relation_revisions
WHEN EXISTS (
  SELECT 1 FROM organization_relation_revisions other
  WHERE json_extract(other.snapshot_json, '$.from_organization_id') = json_extract(NEW.snapshot_json, '$.from_organization_id')
    AND json_extract(other.snapshot_json, '$.to_organization_id') = json_extract(NEW.snapshot_json, '$.to_organization_id')
    AND json_extract(other.snapshot_json, '$.kind') = json_extract(NEW.snapshot_json, '$.kind')
    AND other.record_id != NEW.record_id
    AND other.revision = (SELECT max(latest.revision) FROM organization_relation_revisions latest WHERE latest.record_id = other.record_id)
    AND (json_extract(other.snapshot_json, '$.ends_on') IS NULL OR json_extract(NEW.snapshot_json, '$.starts_on') IS NULL
      OR json_extract(NEW.snapshot_json, '$.starts_on') < json_extract(other.snapshot_json, '$.ends_on'))
    AND (json_extract(NEW.snapshot_json, '$.ends_on') IS NULL OR json_extract(other.snapshot_json, '$.starts_on') IS NULL
      OR json_extract(other.snapshot_json, '$.starts_on') < json_extract(NEW.snapshot_json, '$.ends_on'))
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_relation_overlap'); END;
--> statement-breakpoint
DROP TRIGGER organization_revision_no_delete;
--> statement-breakpoint
-- 部署、メモ、組織どうしの関係のどれかの版が指す組織は消せない。
CREATE TRIGGER organization_revision_no_delete BEFORE DELETE ON organization_revisions
WHEN EXISTS (
  SELECT 1 FROM organization_department_revisions department
  WHERE json_extract(department.snapshot_json, '$.organization_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM organization_note_revisions note
  WHERE json_extract(note.snapshot_json, '$.organization_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM organization_relation_revisions relation
  WHERE json_extract(relation.snapshot_json, '$.from_organization_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM organization_relation_revisions relation
  WHERE json_extract(relation.snapshot_json, '$.to_organization_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:organization_referenced'); END;
