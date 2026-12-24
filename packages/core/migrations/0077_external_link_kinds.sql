-- 外部リンクの種類に、点と下線の区切りと100文字までを許す。別のシステムの種類は、点や下線で区切った名前や、
-- 識別子を含む長い名前を持つことがある。CHECK は後から変えられないので、写しの表を作り直して行を戻す。版の表と、
-- 版の表に付くtriggerは変えない。
CREATE TABLE _stage_organization_links AS SELECT * FROM organization_links;
--> statement-breakpoint
DROP TABLE organization_links;
--> statement-breakpoint
CREATE TABLE organization_links (
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 100 AND kind NOT GLOB '*[^a-z0-9._-]*' AND kind NOT GLOB '[._-]*' AND kind NOT GLOB '*[._-]' AND kind NOT GLOB '*[._-][._-]*'),
  external_id TEXT NOT NULL CHECK (length(external_id) BETWEEN 1 AND 500 AND external_id = trim(external_id) AND (kind != 'email' OR external_id = lower(external_id))),
  organization_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (kind, external_id),
  FOREIGN KEY (organization_id, revision) REFERENCES organization_revisions(record_id, revision)
);
--> statement-breakpoint
CREATE INDEX organization_links_organization ON organization_links(organization_id);
--> statement-breakpoint
INSERT INTO organization_links (kind, external_id, organization_id, revision) SELECT kind, external_id, organization_id, revision FROM _stage_organization_links;
--> statement-breakpoint
DROP TABLE _stage_organization_links;
--> statement-breakpoint
CREATE TRIGGER organization_links_latest_only BEFORE INSERT ON organization_links
WHEN NEW.revision IS NOT (SELECT revision FROM organization_heads WHERE record_id = NEW.organization_id)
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
WHEN OLD.revision = (SELECT revision FROM organization_heads WHERE record_id = OLD.organization_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE _stage_person_links AS SELECT * FROM person_links;
--> statement-breakpoint
DROP TABLE person_links;
--> statement-breakpoint
CREATE TABLE person_links (
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 100 AND kind NOT GLOB '*[^a-z0-9._-]*' AND kind NOT GLOB '[._-]*' AND kind NOT GLOB '*[._-]' AND kind NOT GLOB '*[._-][._-]*'),
  external_id TEXT NOT NULL CHECK (length(external_id) BETWEEN 1 AND 500 AND external_id = trim(external_id) AND (kind != 'email' OR external_id = lower(external_id))),
  person_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (kind, external_id),
  FOREIGN KEY (person_id, revision) REFERENCES person_revisions(record_id, revision)
);
--> statement-breakpoint
CREATE INDEX person_links_person ON person_links(person_id);
--> statement-breakpoint
INSERT INTO person_links (kind, external_id, person_id, revision) SELECT kind, external_id, person_id, revision FROM _stage_person_links;
--> statement-breakpoint
DROP TABLE _stage_person_links;
--> statement-breakpoint
CREATE TRIGGER person_links_latest_only BEFORE INSERT ON person_links
WHEN NEW.revision IS NOT (SELECT revision FROM person_heads WHERE record_id = NEW.person_id)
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
WHEN OLD.revision = (SELECT revision FROM person_heads WHERE record_id = OLD.person_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
