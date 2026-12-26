-- 業務の記録に付けるファイルの版と、ファイルごとに最新の版を一行で持つ表と、どの記録に付いているかの表を足す。題名と結んだ添付を
-- 版で持つ。最新の版の表は版の表のtriggerだけが書き、版は戻らない。付け先の種類は、どれを受け付けるかを入口が決めるので、ここ
-- では並べず、文字の形だけを確かめる。
CREATE TABLE file_revisions (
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
CREATE TABLE file_heads (
  record_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  FOREIGN KEY (record_id, revision) REFERENCES file_revisions(record_id, revision)
);
--> statement-breakpoint
CREATE TABLE file_links (
  type TEXT NOT NULL CHECK (type <> '' AND type NOT GLOB '*[^a-z_]*'),
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  file_id TEXT NOT NULL REFERENCES file_heads(record_id),
  linked_by_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  linked_at TEXT NOT NULL,
  PRIMARY KEY (type, record_id, file_id)
) WITHOUT ROWID;
--> statement-breakpoint
-- 記録に付いたファイルを、並べ直さずに新しく付けた順に読む。
CREATE INDEX file_links_recent ON file_links(type, record_id, linked_at, file_id);
--> statement-breakpoint
-- ファイルの付け先を引く。
CREATE INDEX file_links_file ON file_links(file_id);
--> statement-breakpoint
CREATE TRIGGER file_revision_no_update BEFORE UPDATE ON file_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER file_revision_head AFTER INSERT ON file_revisions
BEGIN
  SELECT raise(ABORT, 'catalog_revision_conflict')
  WHERE NEW.revision IS NOT coalesce((SELECT revision FROM file_heads WHERE record_id = NEW.record_id), 0) + 1;
  INSERT INTO file_heads (record_id, revision) VALUES (NEW.record_id, NEW.revision)
    ON CONFLICT (record_id) DO UPDATE SET revision = excluded.revision;
END;
--> statement-breakpoint
CREATE TRIGGER file_revision_deleted AFTER DELETE ON file_revisions
BEGIN
  DELETE FROM file_heads WHERE record_id = OLD.record_id AND revision = OLD.revision;
END;
--> statement-breakpoint
CREATE TRIGGER file_heads_forward_only BEFORE UPDATE ON file_heads
WHEN NEW.record_id IS NOT OLD.record_id OR NEW.revision <= OLD.revision
BEGIN SELECT raise(ABORT, 'catalog_head_backwards'); END;
--> statement-breakpoint
CREATE TRIGGER file_heads_no_delete BEFORE DELETE ON file_heads
WHEN EXISTS (SELECT 1 FROM file_revisions saved WHERE saved.record_id = OLD.record_id AND saved.revision = OLD.revision)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
