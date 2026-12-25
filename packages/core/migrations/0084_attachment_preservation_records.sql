-- 添付の表を、添付と保全の表だけで使えるようにする。ほかの表を読むtriggerと、監査の表への外部キーを外す。
-- 保全の表は、監査の記録のIDだけを持つ。監査は、保全の書き込みと同じバッチで保存する側が残す。CHECK と外部キーは後から
-- 変えられないので、表を作り直して行を戻す。写せない行があれば、移行全体が止まって元のまま残る。
-- ほかの表が保全の表を指しているので、外部キーの確認を、行を戻し終える所まで遅らせる。
PRAGMA defer_foreign_keys = ON;
--> statement-breakpoint
DROP TRIGGER system_attachments_retirement_frozen_insert;
--> statement-breakpoint
DROP TRIGGER system_attachments_retirement_frozen_update;
--> statement-breakpoint
DROP TRIGGER system_attachments_retirement_frozen_delete;
--> statement-breakpoint
CREATE TABLE _stage_system_attachment_preservations AS SELECT * FROM system_attachment_preservations ORDER BY rowid;
--> statement-breakpoint
DROP TABLE system_attachment_preservations;
--> statement-breakpoint
CREATE TABLE system_attachment_preservations (
  id TEXT PRIMARY KEY NOT NULL,
  attachment_id TEXT NOT NULL,
  plaintext_sha256 TEXT NOT NULL CHECK (length(plaintext_sha256) = 64),
  kind TEXT NOT NULL CHECK (kind IN ('hold', 'retention')),
  retain_until INTEGER,
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
  created_by_account_id TEXT NOT NULL,
  created_at INTEGER NOT NULL CHECK (created_at >= 0),
  created_audit_event_id TEXT NOT NULL UNIQUE,
  revision INTEGER NOT NULL CHECK (revision IN (1, 2)),
  release_operation_id TEXT UNIQUE,
  released_by_account_id TEXT,
  released_at INTEGER,
  release_reason TEXT,
  release_audit_event_id TEXT UNIQUE,
  CHECK ((kind = 'hold' AND retain_until IS NULL) OR (kind = 'retention' AND retain_until IS NOT NULL AND retain_until > created_at)),
  CHECK ((revision = 1 AND release_operation_id IS NULL AND released_by_account_id IS NULL AND released_at IS NULL AND release_reason IS NULL AND release_audit_event_id IS NULL)
    OR (revision = 2 AND kind = 'hold' AND release_operation_id IS NOT NULL AND released_by_account_id IS NOT NULL AND released_at IS NOT NULL AND released_at >= created_at AND release_reason IS NOT NULL AND length(trim(release_reason)) BETWEEN 1 AND 1000 AND release_audit_event_id IS NOT NULL)),
  CHECK (length(id) = 36 AND id NOT GLOB '*[^0-9a-f-]*' AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND length(replace(id, '-', '')) = 32 AND substr(id, 15, 1) GLOB '[1-8]' AND substr(id, 20, 1) GLOB '[89ab]')
);
--> statement-breakpoint
CREATE INDEX system_attachment_preservations_target_idx ON system_attachment_preservations(attachment_id, id);
--> statement-breakpoint
INSERT INTO system_attachment_preservations (id, attachment_id, plaintext_sha256, kind, retain_until, reason, created_by_account_id, created_at, created_audit_event_id, revision, release_operation_id, released_by_account_id, released_at, release_reason, release_audit_event_id)
SELECT id, attachment_id, plaintext_sha256, kind, retain_until, reason, created_by_account_id, created_at, created_audit_event_id, revision, release_operation_id, released_by_account_id, released_at, release_reason, release_audit_event_id
FROM _stage_system_attachment_preservations ORDER BY rowid;
--> statement-breakpoint
DROP TABLE _stage_system_attachment_preservations;
--> statement-breakpoint
CREATE TRIGGER system_attachment_preservations_insert
BEFORE INSERT ON system_attachment_preservations
BEGIN
  SELECT RAISE(ABORT, 'attachment_preservation_target_unavailable')
  WHERE NEW.revision <> 1 OR NOT EXISTS (
    SELECT 1 FROM system_attachments WHERE id = NEW.attachment_id AND status IN ('uploading', 'pending', 'linked')
      AND wrapped_dek IS NOT NULL AND plaintext_sha256 = NEW.plaintext_sha256 AND created_at <= NEW.created_at
  );
END;
--> statement-breakpoint
CREATE TRIGGER system_attachment_preservations_update
BEFORE UPDATE ON system_attachment_preservations
BEGIN
  SELECT RAISE(ABORT, 'attachment_preservation_immutable')
  WHERE OLD.revision <> 1 OR NEW.revision <> 2 OR OLD.kind <> 'hold'
    OR NEW.id IS NOT OLD.id OR NEW.attachment_id IS NOT OLD.attachment_id OR NEW.plaintext_sha256 IS NOT OLD.plaintext_sha256
    OR NEW.kind IS NOT OLD.kind OR NEW.retain_until IS NOT OLD.retain_until OR NEW.reason IS NOT OLD.reason
    OR NEW.created_by_account_id IS NOT OLD.created_by_account_id OR NEW.created_at IS NOT OLD.created_at
    OR NEW.created_audit_event_id IS NOT OLD.created_audit_event_id;
END;
--> statement-breakpoint
CREATE TRIGGER system_attachment_preservations_delete
BEFORE DELETE ON system_attachment_preservations
BEGIN
  SELECT RAISE(ABORT, 'attachment_preservation_immutable');
END;
--> statement-breakpoint
-- 記録の引退で凍結した添付と、記録の保全の申請が指す、まだ紐付いていない添付を、無期限の保全に直す。どちらの機能も
-- 廃止したので、対象はもう増えない。保全の行が、これまでのtriggerと掃除の条件の代わりに、鍵の破棄と削除を断る。
CREATE TABLE _stage_attachment_holds AS
SELECT
  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-8' || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))) AS id,
  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-8' || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))) AS audit_event_id,
  attachment.id AS attachment_id,
  attachment.plaintext_sha256,
  source.account_id,
  source.reason,
  max(attachment.created_at, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) AS created_at
FROM (
  SELECT pin.attachment_id, json_extract(freeze.snapshot_json, '$.actorAccountId') AS account_id,
    'Frozen by a record retirement' AS reason
  FROM system_record_retirement_attachment_pins pin
  JOIN system_record_retirement_receipts receipt ON receipt.id = pin.receipt_id
  JOIN system_record_retirement_plans plan ON plan.id = receipt.plan_id
  JOIN system_record_source_freezes freeze ON freeze.id = plan.freeze_id AND freeze.revision = 1
  UNION ALL
  SELECT attachment.id, proposal.created_by_account_id, 'Referenced by a record preservation request'
  FROM system_proposals proposal
  JOIN system_attachments attachment ON attachment.id = json_extract(proposal.body_json, '$.attachmentId')
  WHERE json_extract(proposal.body_json, '$.operation') = 'system.record.preserve' AND attachment.linked_at IS NULL
) source
JOIN system_attachments attachment ON attachment.id = source.attachment_id AND attachment.wrapped_dek IS NOT NULL
GROUP BY attachment.id;
--> statement-breakpoint
INSERT INTO system_audit_events (event_id, action, target_type, target_id, outcome, after_json, occurred_at)
SELECT audit_event_id, 'system.attachment.preservation.created', 'system:attachment-preservation', id, 'succeeded',
  json_object('id', id, 'attachmentId', attachment_id, 'sha256', plaintext_sha256, 'kind', 'hold', 'retainUntil', NULL,
    'reason', reason, 'actorAccountId', account_id,
    'createdAt', strftime('%Y-%m-%dT%H:%M:%fZ', created_at / 1000.0, 'unixepoch'),
    'auditEventId', audit_event_id, 'revision', 1, 'release', NULL),
  created_at
FROM _stage_attachment_holds;
--> statement-breakpoint
INSERT INTO system_attachment_preservations
  (id, attachment_id, plaintext_sha256, kind, reason, created_by_account_id, created_at, created_audit_event_id, revision)
SELECT id, attachment_id, plaintext_sha256, 'hold', reason, account_id, created_at, audit_event_id, 1
FROM _stage_attachment_holds;
--> statement-breakpoint
DROP TABLE _stage_attachment_holds;
