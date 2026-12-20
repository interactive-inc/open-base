-- 社外の組織と人物に、記録ごとに最新の版を一行で持つ表（organization_heads、person_heads）を足す。読み取りと検査は
-- 版の最大を求めずに、最新の版の表と記録の識別子と版で結ぶ。表は版の表のtriggerだけが書く。
-- 版を足すと、最新の版の次の版（記録が無ければ版1）だけを受け付け、最新の版を一つ進める。版を消すと、その版を指す
-- 最新の版の行を消す。最新の版は戻らず、指す版が残る間は消せない。
-- 外部リンクの写しは最新の版を指すので、最新の版を進めた後に同じtriggerで入れ替える。triggerの順序に頼らない。
-- 既にある版からは記録ごとの版の最大で埋め、版の表と一致することを確かめてからtriggerを入れ替える。一致しなければ
-- 移行を止める。
CREATE TABLE organization_heads (
  record_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  FOREIGN KEY (record_id, revision) REFERENCES organization_revisions(record_id, revision)
);
--> statement-breakpoint
INSERT INTO organization_heads (record_id, revision)
  SELECT record_id, max(revision) FROM organization_revisions GROUP BY record_id;
--> statement-breakpoint
CREATE TABLE person_heads (
  record_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  FOREIGN KEY (record_id, revision) REFERENCES person_revisions(record_id, revision)
);
--> statement-breakpoint
INSERT INTO person_heads (record_id, revision)
  SELECT record_id, max(revision) FROM person_revisions GROUP BY record_id;
--> statement-breakpoint
-- 埋めた最新の版が、記録ごとの版の最大と一致することを確かめる。一致しない行があればCHECKが移行を止める。
CREATE TABLE catalog_heads_backfill_check (
  head_table TEXT NOT NULL,
  mismatches INTEGER NOT NULL CHECK (mismatches = 0)
);
--> statement-breakpoint
INSERT INTO catalog_heads_backfill_check (head_table, mismatches) VALUES
  ('organization_heads', (SELECT count(*) FROM (
    SELECT record_id, max(revision) FROM organization_revisions GROUP BY record_id
    EXCEPT SELECT record_id, revision FROM organization_heads
  )) + (SELECT count(*) FROM (
    SELECT record_id, revision FROM organization_heads
    EXCEPT SELECT record_id, max(revision) FROM organization_revisions GROUP BY record_id
  ))),
  ('person_heads', (SELECT count(*) FROM (
    SELECT record_id, max(revision) FROM person_revisions GROUP BY record_id
    EXCEPT SELECT record_id, revision FROM person_heads
  )) + (SELECT count(*) FROM (
    SELECT record_id, revision FROM person_heads
    EXCEPT SELECT record_id, max(revision) FROM person_revisions GROUP BY record_id
  )));
--> statement-breakpoint
DROP TABLE catalog_heads_backfill_check;
--> statement-breakpoint
CREATE TRIGGER organization_heads_forward_only BEFORE UPDATE ON organization_heads
WHEN NEW.record_id IS NOT OLD.record_id OR NEW.revision <= OLD.revision
BEGIN SELECT raise(ABORT, 'catalog_head_backwards'); END;
--> statement-breakpoint
CREATE TRIGGER organization_heads_no_delete BEFORE DELETE ON organization_heads
WHEN EXISTS (SELECT 1 FROM organization_revisions saved WHERE saved.record_id = OLD.record_id AND saved.revision = OLD.revision)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
DROP TRIGGER organization_revision_append;
--> statement-breakpoint
DROP TRIGGER organization_revision_follow_links;
--> statement-breakpoint
CREATE TRIGGER organization_revision_head AFTER INSERT ON organization_revisions
BEGIN
  SELECT raise(ABORT, 'catalog_revision_conflict')
  WHERE NEW.revision IS NOT coalesce((SELECT revision FROM organization_heads WHERE record_id = NEW.record_id), 0) + 1;
  INSERT INTO organization_heads (record_id, revision) VALUES (NEW.record_id, NEW.revision)
    ON CONFLICT (record_id) DO UPDATE SET revision = excluded.revision;
  DELETE FROM organization_links WHERE organization_id = NEW.record_id;
  INSERT INTO organization_links (kind, external_id, organization_id, revision)
    SELECT json_extract(link.value, '$.kind'), json_extract(link.value, '$.id'), NEW.record_id, NEW.revision
    FROM json_each(NEW.snapshot_json, '$.links') link;
END;
--> statement-breakpoint
DROP TRIGGER organization_revision_deleted;
--> statement-breakpoint
CREATE TRIGGER organization_revision_deleted AFTER DELETE ON organization_revisions
BEGIN
  DELETE FROM organization_heads WHERE record_id = OLD.record_id AND revision = OLD.revision;
  DELETE FROM organization_links WHERE organization_id = OLD.record_id AND revision = OLD.revision;
  DELETE FROM organization_registration_receipts WHERE organization_id = OLD.record_id AND revision = OLD.revision;
END;
--> statement-breakpoint
DROP TRIGGER organization_links_latest_only;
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
DROP TRIGGER organization_links_keep_latest;
--> statement-breakpoint
CREATE TRIGGER organization_links_keep_latest BEFORE DELETE ON organization_links
WHEN OLD.revision = (SELECT revision FROM organization_heads WHERE record_id = OLD.organization_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER person_heads_forward_only BEFORE UPDATE ON person_heads
WHEN NEW.record_id IS NOT OLD.record_id OR NEW.revision <= OLD.revision
BEGIN SELECT raise(ABORT, 'catalog_head_backwards'); END;
--> statement-breakpoint
CREATE TRIGGER person_heads_no_delete BEFORE DELETE ON person_heads
WHEN EXISTS (SELECT 1 FROM person_revisions saved WHERE saved.record_id = OLD.record_id AND saved.revision = OLD.revision)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
DROP TRIGGER person_revision_append;
--> statement-breakpoint
DROP TRIGGER person_revision_follow_links;
--> statement-breakpoint
CREATE TRIGGER person_revision_head AFTER INSERT ON person_revisions
BEGIN
  SELECT raise(ABORT, 'catalog_revision_conflict')
  WHERE NEW.revision IS NOT coalesce((SELECT revision FROM person_heads WHERE record_id = NEW.record_id), 0) + 1;
  INSERT INTO person_heads (record_id, revision) VALUES (NEW.record_id, NEW.revision)
    ON CONFLICT (record_id) DO UPDATE SET revision = excluded.revision;
  DELETE FROM person_links WHERE person_id = NEW.record_id;
  INSERT INTO person_links (kind, external_id, person_id, revision)
    SELECT json_extract(link.value, '$.kind'), json_extract(link.value, '$.id'), NEW.record_id, NEW.revision
    FROM json_each(NEW.snapshot_json, '$.links') link;
END;
--> statement-breakpoint
DROP TRIGGER person_revision_deleted;
--> statement-breakpoint
CREATE TRIGGER person_revision_deleted AFTER DELETE ON person_revisions
BEGIN
  DELETE FROM person_heads WHERE record_id = OLD.record_id AND revision = OLD.revision;
  DELETE FROM person_links WHERE person_id = OLD.record_id AND revision = OLD.revision;
  DELETE FROM person_registration_receipts WHERE person_id = OLD.record_id AND revision = OLD.revision;
END;
--> statement-breakpoint
DROP TRIGGER person_links_latest_only;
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
DROP TRIGGER person_links_keep_latest;
--> statement-breakpoint
CREATE TRIGGER person_links_keep_latest BEFORE DELETE ON person_links
WHEN OLD.revision = (SELECT revision FROM person_heads WHERE record_id = OLD.person_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
