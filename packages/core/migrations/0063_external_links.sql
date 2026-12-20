-- 社外の組織と人物の外部リンクと、登録の受付。外部リンクは別のシステムで同じ記録を指す「種類と ID」の組で、版の
-- snapshot_json の links に持つ。links を持たない以前の版は外部リンクが無い版として扱う。
-- organization_links と person_links は最新の版の外部リンクだけを持つ。版を足すとtriggerが入れ替え、一つの外部
-- リンクは一つの組織（人物）にだけ属する。登録の受付は同じ冪等キーの再送を同じ結果に戻すために、足した版か、版を
-- 足さなかったときに照合した版を残す。
CREATE TABLE organization_links (
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 64 AND kind NOT GLOB '*[^a-z0-9-]*' AND kind NOT GLOB '-*' AND kind NOT GLOB '*-' AND kind NOT GLOB '*--*'),
  external_id TEXT NOT NULL CHECK (length(external_id) BETWEEN 1 AND 500 AND external_id = trim(external_id) AND (kind != 'email' OR external_id = lower(external_id))),
  organization_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (kind, external_id),
  FOREIGN KEY (organization_id, revision) REFERENCES organization_revisions(record_id, revision)
);
--> statement-breakpoint
CREATE INDEX organization_links_organization ON organization_links(organization_id);
--> statement-breakpoint
CREATE TRIGGER organization_links_latest_only BEFORE INSERT ON organization_links
WHEN NEW.revision IS NOT (SELECT max(revision) FROM organization_revisions WHERE record_id = NEW.organization_id)
  OR NOT EXISTS (
    SELECT 1 FROM organization_revisions saved, json_each(saved.snapshot_json, '$.links') link
    WHERE saved.record_id = NEW.organization_id AND saved.revision = NEW.revision
      AND json_extract(link.value, '$.kind') IS NEW.kind AND json_extract(link.value, '$.id') IS NEW.external_id
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_link_not_latest'); END;
--> statement-breakpoint
CREATE TRIGGER organization_links_no_update BEFORE UPDATE ON organization_links
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER organization_links_keep_latest BEFORE DELETE ON organization_links
WHEN OLD.revision = (SELECT max(revision) FROM organization_revisions WHERE record_id = OLD.organization_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER organization_revision_links BEFORE INSERT ON organization_revisions
WHEN json_type(NEW.snapshot_json, '$.links') IS NOT NULL AND (
  json_type(NEW.snapshot_json, '$.links') != 'array'
  OR json_array_length(NEW.snapshot_json, '$.links') > 50
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.links') link
    WHERE json_type(link.value) != 'object' OR typeof(json_extract(link.value, '$.kind')) != 'text' OR typeof(json_extract(link.value, '$.id')) != 'text'
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_links'); END;
--> statement-breakpoint
CREATE TRIGGER organization_revision_link_taken BEFORE INSERT ON organization_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.links') link
  JOIN organization_links held ON held.kind = json_extract(link.value, '$.kind') AND held.external_id = json_extract(link.value, '$.id')
  WHERE held.organization_id != NEW.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_link_taken'); END;
--> statement-breakpoint
CREATE TRIGGER organization_revision_follow_links AFTER INSERT ON organization_revisions
BEGIN
  DELETE FROM organization_links WHERE organization_id = NEW.record_id;
  INSERT INTO organization_links (kind, external_id, organization_id, revision)
    SELECT json_extract(link.value, '$.kind'), json_extract(link.value, '$.id'), NEW.record_id, NEW.revision
    FROM json_each(NEW.snapshot_json, '$.links') link;
END;
--> statement-breakpoint
CREATE TABLE organization_registration_receipts (
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  request_digest TEXT NOT NULL CHECK (length(request_digest) = 64),
  organization_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('created', 'updated', 'unchanged')),
  request_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (actor_account_id, idempotency_key),
  FOREIGN KEY (organization_id, revision) REFERENCES organization_revisions(record_id, revision),
  CHECK ((outcome = 'created') = (revision = 1) OR outcome = 'unchanged')
);
--> statement-breakpoint
CREATE TRIGGER organization_registration_receipt_no_update BEFORE UPDATE ON organization_registration_receipts
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER organization_registration_receipt_no_delete BEFORE DELETE ON organization_registration_receipts
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE person_links (
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 64 AND kind NOT GLOB '*[^a-z0-9-]*' AND kind NOT GLOB '-*' AND kind NOT GLOB '*-' AND kind NOT GLOB '*--*'),
  external_id TEXT NOT NULL CHECK (length(external_id) BETWEEN 1 AND 500 AND external_id = trim(external_id) AND (kind != 'email' OR external_id = lower(external_id))),
  person_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (kind, external_id),
  FOREIGN KEY (person_id, revision) REFERENCES person_revisions(record_id, revision)
);
--> statement-breakpoint
CREATE INDEX person_links_person ON person_links(person_id);
--> statement-breakpoint
CREATE TRIGGER person_links_latest_only BEFORE INSERT ON person_links
WHEN NEW.revision IS NOT (SELECT max(revision) FROM person_revisions WHERE record_id = NEW.person_id)
  OR NOT EXISTS (
    SELECT 1 FROM person_revisions saved, json_each(saved.snapshot_json, '$.links') link
    WHERE saved.record_id = NEW.person_id AND saved.revision = NEW.revision
      AND json_extract(link.value, '$.kind') IS NEW.kind AND json_extract(link.value, '$.id') IS NEW.external_id
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:person_link_not_latest'); END;
--> statement-breakpoint
CREATE TRIGGER person_links_no_update BEFORE UPDATE ON person_links
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER person_links_keep_latest BEFORE DELETE ON person_links
WHEN OLD.revision = (SELECT max(revision) FROM person_revisions WHERE record_id = OLD.person_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_links BEFORE INSERT ON person_revisions
WHEN json_type(NEW.snapshot_json, '$.links') IS NOT NULL AND (
  json_type(NEW.snapshot_json, '$.links') != 'array'
  OR json_array_length(NEW.snapshot_json, '$.links') > 50
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.links') link
    WHERE json_type(link.value) != 'object' OR typeof(json_extract(link.value, '$.kind')) != 'text' OR typeof(json_extract(link.value, '$.id')) != 'text'
  )
) OR (json_type(NEW.snapshot_json, '$.aliases') IS NOT NULL AND (
  json_type(NEW.snapshot_json, '$.aliases') != 'array'
  OR json_array_length(NEW.snapshot_json, '$.aliases') > 20
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.aliases') alias
    WHERE alias.type != 'text' OR length(alias.value) NOT BETWEEN 1 AND 200
  )
))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:person_links'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_link_taken BEFORE INSERT ON person_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.links') link
  JOIN person_links held ON held.kind = json_extract(link.value, '$.kind') AND held.external_id = json_extract(link.value, '$.id')
  WHERE held.person_id != NEW.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:person_link_taken'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_follow_links AFTER INSERT ON person_revisions
BEGIN
  DELETE FROM person_links WHERE person_id = NEW.record_id;
  INSERT INTO person_links (kind, external_id, person_id, revision)
    SELECT json_extract(link.value, '$.kind'), json_extract(link.value, '$.id'), NEW.record_id, NEW.revision
    FROM json_each(NEW.snapshot_json, '$.links') link;
END;
--> statement-breakpoint
CREATE TABLE person_registration_receipts (
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  request_digest TEXT NOT NULL CHECK (length(request_digest) = 64),
  person_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('created', 'updated', 'unchanged')),
  request_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (actor_account_id, idempotency_key),
  FOREIGN KEY (person_id, revision) REFERENCES person_revisions(record_id, revision),
  CHECK ((outcome = 'created') = (revision = 1) OR outcome = 'unchanged')
);
--> statement-breakpoint
CREATE TRIGGER person_registration_receipt_no_update BEFORE UPDATE ON person_registration_receipts
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER person_registration_receipt_no_delete BEFORE DELETE ON person_registration_receipts
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
