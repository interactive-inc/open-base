-- 所属が終わったことだけが分かり、終わった日が分からないことを、終わり方のある、終了日の null で表せるようにする。終わった日が
-- 分からない所属は、いつまで重なっていたかを決められないので、重なりを確かめない。異動は、次の所属が始まる日と比べるので、終了日が
-- 要る。CHECK は後から変えられないので、版の表を作り直して行を戻し、付いていた索引とtriggerを作り直す。変えるtriggerは、重なりを断る
-- affiliation_no_overlap だけ。
CREATE TABLE _stage_affiliation_revisions AS SELECT * FROM affiliation_revisions;
--> statement-breakpoint
DROP TABLE affiliation_revisions;
--> statement-breakpoint
CREATE TABLE affiliation_revisions (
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
  CHECK (json_type(snapshot_json, '$.reason') IS NULL OR (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000)),
  CHECK (typeof(json_extract(snapshot_json, '$.person_id')) = 'text' AND length(json_extract(snapshot_json, '$.person_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.organization_id')) = 'text' AND length(json_extract(snapshot_json, '$.organization_id')) = 36),
  CHECK (json_type(snapshot_json, '$.department_id') IS 'null' OR (typeof(json_extract(snapshot_json, '$.department_id')) = 'text' AND length(json_extract(snapshot_json, '$.department_id')) = 36)),
  CHECK (json_type(snapshot_json, '$.title') IS 'null' OR (typeof(json_extract(snapshot_json, '$.title')) = 'text' AND length(json_extract(snapshot_json, '$.title')) BETWEEN 1 AND 200)),
  CHECK (json_type(snapshot_json, '$.starts_on') IS 'null' OR (typeof(json_extract(snapshot_json, '$.starts_on')) = 'text' AND json_extract(snapshot_json, '$.starts_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]')),
  CHECK (json_type(snapshot_json, '$.starts_on') IS NOT 'null' OR json_type(snapshot_json, '$.department_id') IS 'null'),
  CHECK (json_type(snapshot_json, '$.ends_on') IS 'null' OR (typeof(json_extract(snapshot_json, '$.ends_on')) = 'text' AND json_extract(snapshot_json, '$.ends_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]' AND (json_type(snapshot_json, '$.starts_on') IS 'null' OR json_extract(snapshot_json, '$.ends_on') > json_extract(snapshot_json, '$.starts_on')))),
  CHECK (json_type(snapshot_json, '$.ends_on') IS 'null' OR json_type(snapshot_json, '$.ending') IS 'object'),
  CHECK (json_type(snapshot_json, '$.ending') IS 'null' OR json_extract(snapshot_json, '$.ending.type') IN ('left', 'unknown') OR (json_extract(snapshot_json, '$.ending.type') = 'transferred' AND json_type(snapshot_json, '$.ends_on') IS NOT 'null' AND typeof(json_extract(snapshot_json, '$.ending.next_id')) = 'text' AND json_extract(snapshot_json, '$.ending.next_id') IS NOT record_id)),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'voided'))
);
--> statement-breakpoint
CREATE INDEX affiliation_person ON affiliation_revisions(json_extract(snapshot_json, '$.person_id'));
--> statement-breakpoint
CREATE INDEX affiliation_organization ON affiliation_revisions(json_extract(snapshot_json, '$.organization_id'));
--> statement-breakpoint
INSERT INTO affiliation_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) SELECT record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM _stage_affiliation_revisions;
--> statement-breakpoint
DROP TABLE _stage_affiliation_revisions;
--> statement-breakpoint
CREATE TRIGGER affiliation_revision_append BEFORE INSERT ON affiliation_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM affiliation_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_revision_no_update BEFORE UPDATE ON affiliation_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_subject_fixed BEFORE INSERT ON affiliation_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM affiliation_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.person_id') IS json_extract(NEW.snapshot_json, '$.person_id')
    AND json_extract(first.snapshot_json, '$.organization_id') IS json_extract(NEW.snapshot_json, '$.organization_id')
    AND json_extract(first.snapshot_json, '$.department_id') IS json_extract(NEW.snapshot_json, '$.department_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_final BEFORE INSERT ON affiliation_revisions
WHEN EXISTS (
  SELECT 1 FROM affiliation_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'voided'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_voided'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_no_overlap BEFORE INSERT ON affiliation_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'active'
  AND (json_extract(NEW.snapshot_json, '$.ends_on') IS NOT NULL OR json_type(NEW.snapshot_json, '$.ending') IS 'null')
  AND EXISTS (
  SELECT 1 FROM affiliation_revisions other
  WHERE other.record_id != NEW.record_id
    AND json_extract(other.snapshot_json, '$.person_id') = json_extract(NEW.snapshot_json, '$.person_id')
    AND other.revision = (SELECT max(v.revision) FROM affiliation_revisions v WHERE v.record_id = other.record_id)
    AND json_extract(other.snapshot_json, '$.status') = 'active'
    AND json_extract(other.snapshot_json, '$.organization_id') = json_extract(NEW.snapshot_json, '$.organization_id')
    AND json_extract(other.snapshot_json, '$.department_id') IS json_extract(NEW.snapshot_json, '$.department_id')
    AND (json_extract(other.snapshot_json, '$.ends_on') IS NOT NULL OR json_type(other.snapshot_json, '$.ending') IS 'null')
    AND (json_extract(other.snapshot_json, '$.ends_on') IS NULL OR json_extract(NEW.snapshot_json, '$.starts_on') IS NULL OR json_extract(NEW.snapshot_json, '$.starts_on') < json_extract(other.snapshot_json, '$.ends_on'))
    AND (json_extract(NEW.snapshot_json, '$.ends_on') IS NULL OR json_extract(other.snapshot_json, '$.starts_on') IS NULL OR json_extract(other.snapshot_json, '$.starts_on') < json_extract(NEW.snapshot_json, '$.ends_on'))
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_overlap'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_transfer_target BEFORE INSERT ON affiliation_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'active'
  AND json_extract(NEW.snapshot_json, '$.ending.type') = 'transferred'
  AND NOT EXISTS (
    SELECT 1 FROM affiliation_revisions next
    WHERE next.record_id = json_extract(NEW.snapshot_json, '$.ending.next_id')
      AND next.revision = (SELECT max(v.revision) FROM affiliation_revisions v WHERE v.record_id = next.record_id)
      AND json_extract(next.snapshot_json, '$.status') = 'active'
      AND json_extract(next.snapshot_json, '$.person_id') = json_extract(NEW.snapshot_json, '$.person_id')
      AND json_extract(next.snapshot_json, '$.organization_id') = json_extract(NEW.snapshot_json, '$.organization_id')
      AND json_extract(next.snapshot_json, '$.starts_on') = json_extract(NEW.snapshot_json, '$.ends_on')
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_transfer_target_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_revision_no_delete BEFORE DELETE ON affiliation_revisions
WHEN EXISTS (
  SELECT 1 FROM affiliation_role_revisions role
  WHERE json_extract(role.snapshot_json, '$.affiliation_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM affiliation_note_revisions note
  WHERE json_extract(note.snapshot_json, '$.affiliation_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM affiliation_revisions other
  WHERE other.record_id IS NOT OLD.record_id AND json_extract(other.snapshot_json, '$.ending.next_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:affiliation_referenced'); END;
