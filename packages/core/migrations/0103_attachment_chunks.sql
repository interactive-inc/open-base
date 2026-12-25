-- 本体をかたまりごとに暗号化した添付は、行に IV を持たない。`content_iv` を、丸ごと暗号化した以前の添付だけが持つ列にする。
-- SQLite は列の NOT NULL を外せないので、同じ値の列へ移して置き換える。
DROP TRIGGER system_attachment_preservation_content_guard;
--> statement-breakpoint
ALTER TABLE system_attachments ADD COLUMN whole_content_iv TEXT;
--> statement-breakpoint
UPDATE system_attachments SET whole_content_iv = content_iv;
--> statement-breakpoint
ALTER TABLE system_attachments DROP COLUMN content_iv;
--> statement-breakpoint
ALTER TABLE system_attachments RENAME COLUMN whole_content_iv TO content_iv;
--> statement-breakpoint
CREATE TRIGGER system_attachment_preservation_content_guard
BEFORE UPDATE ON system_attachments
WHEN NEW.id IS NOT OLD.id OR NEW.owner_account_id IS NOT OLD.owner_account_id
  OR NEW.object_key IS NOT OLD.object_key OR NEW.plaintext_sha256 IS NOT OLD.plaintext_sha256
  OR NEW.content_type IS NOT OLD.content_type OR NEW.byte_size IS NOT OLD.byte_size
  OR NEW.file_name IS NOT OLD.file_name OR NEW.content_iv IS NOT OLD.content_iv OR NEW.created_at IS NOT OLD.created_at
  OR (NEW.status <> 'erased' AND (NEW.wrapped_dek IS NOT OLD.wrapped_dek OR NEW.wrapped_dek_iv IS NOT OLD.wrapped_dek_iv OR NEW.kek_version IS NOT OLD.kek_version))
BEGIN
  SELECT RAISE(ABORT, 'attachment_preserved_content_immutable')
  WHERE EXISTS (SELECT 1 FROM system_attachment_preservations WHERE attachment_id = OLD.id);
END;
