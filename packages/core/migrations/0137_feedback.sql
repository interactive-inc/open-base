-- 使う人が不具合、要望、調べごとを報告する台帳を足す。報告の版と最新の版、返信、ラベルの版と最新の版を持つ。報告はラベルを識別子で
-- 指し、ラベルを消しても報告の版は書き換えない。
CREATE TABLE feedback_revisions (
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
  CHECK (json_extract(snapshot_json, '$.type') IN ('bug', 'request', 'question')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('open', 'closed')),
  CHECK (json_type(snapshot_json, '$.label_ids') IS 'array'),
  CHECK (
    revision > 1 OR (
      json_extract(snapshot_json, '$.status') = 'open'
      AND json_extract(snapshot_json, '$.reporter_account_id') IS actor_account_id
    )
  )
);
--> statement-breakpoint
CREATE TABLE feedback_heads (
  record_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  FOREIGN KEY (record_id, revision) REFERENCES feedback_revisions(record_id, revision)
);
--> statement-breakpoint
-- 自分の報告の一覧と、同じ内容の開いた報告を、報告した人から引く。
CREATE INDEX feedback_reporter ON feedback_revisions(json_extract(snapshot_json, '$.reporter_account_id'));
--> statement-breakpoint
CREATE TRIGGER feedback_revision_no_update BEFORE UPDATE ON feedback_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER feedback_revision_head AFTER INSERT ON feedback_revisions
BEGIN
  SELECT raise(ABORT, 'catalog_revision_conflict')
  WHERE NEW.revision IS NOT coalesce((SELECT revision FROM feedback_heads WHERE record_id = NEW.record_id), 0) + 1;
  INSERT INTO feedback_heads (record_id, revision) VALUES (NEW.record_id, NEW.revision)
    ON CONFLICT (record_id) DO UPDATE SET revision = excluded.revision;
END;
--> statement-breakpoint
CREATE TRIGGER feedback_revision_deleted AFTER DELETE ON feedback_revisions
BEGIN
  DELETE FROM feedback_heads WHERE record_id = OLD.record_id AND revision = OLD.revision;
END;
--> statement-breakpoint
CREATE TRIGGER feedback_heads_forward_only BEFORE UPDATE ON feedback_heads
WHEN NEW.record_id IS NOT OLD.record_id OR NEW.revision <= OLD.revision
BEGIN SELECT raise(ABORT, 'catalog_head_backwards'); END;
--> statement-breakpoint
CREATE TRIGGER feedback_heads_no_delete BEFORE DELETE ON feedback_heads
WHEN EXISTS (SELECT 1 FROM feedback_revisions saved WHERE saved.record_id = OLD.record_id AND saved.revision = OLD.revision)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 題、本文、報告した人は、最初の版から変えない。
CREATE TRIGGER feedback_content_fixed BEFORE INSERT ON feedback_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM feedback_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.title') IS json_extract(NEW.snapshot_json, '$.title')
    AND json_extract(first.snapshot_json, '$.body') IS json_extract(NEW.snapshot_json, '$.body')
    AND json_extract(first.snapshot_json, '$.reporter_account_id')
      IS json_extract(NEW.snapshot_json, '$.reporter_account_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
-- 返信は一件ずつ追記し、版を足さない。
CREATE TABLE feedback_replies (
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
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (length(json_extract(snapshot_json, '$.feedback_id')) = 36)
);
--> statement-breakpoint
-- 報告の返信を、並べ直さずに書いた順に読む。
CREATE INDEX feedback_reply_feedback ON feedback_replies(json_extract(snapshot_json, '$.feedback_id'), recorded_at);
--> statement-breakpoint
CREATE TRIGGER feedback_reply_no_update BEFORE UPDATE ON feedback_replies
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TABLE feedback_label_revisions (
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
CREATE TABLE feedback_label_heads (
  record_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  FOREIGN KEY (record_id, revision) REFERENCES feedback_label_revisions(record_id, revision)
);
--> statement-breakpoint
CREATE TRIGGER feedback_label_revision_no_update BEFORE UPDATE ON feedback_label_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER feedback_label_revision_head AFTER INSERT ON feedback_label_revisions
BEGIN
  SELECT raise(ABORT, 'catalog_revision_conflict')
  WHERE NEW.revision IS NOT coalesce((SELECT revision FROM feedback_label_heads WHERE record_id = NEW.record_id), 0) + 1;
  INSERT INTO feedback_label_heads (record_id, revision) VALUES (NEW.record_id, NEW.revision)
    ON CONFLICT (record_id) DO UPDATE SET revision = excluded.revision;
END;
--> statement-breakpoint
CREATE TRIGGER feedback_label_revision_deleted AFTER DELETE ON feedback_label_revisions
BEGIN
  DELETE FROM feedback_label_heads WHERE record_id = OLD.record_id AND revision = OLD.revision;
END;
--> statement-breakpoint
CREATE TRIGGER feedback_label_heads_forward_only BEFORE UPDATE ON feedback_label_heads
WHEN NEW.record_id IS NOT OLD.record_id OR NEW.revision <= OLD.revision
BEGIN SELECT raise(ABORT, 'catalog_head_backwards'); END;
--> statement-breakpoint
CREATE TRIGGER feedback_label_heads_no_delete BEFORE DELETE ON feedback_label_heads
WHEN EXISTS (SELECT 1 FROM feedback_label_revisions saved WHERE saved.record_id = OLD.record_id AND saved.revision = OLD.revision)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
