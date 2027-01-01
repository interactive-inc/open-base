-- 変更理由の本文を複製せず、確認した入力に理由があったかだけを残す。過去の行は判定しない。
ALTER TABLE system_operation_controls ADD COLUMN reason_presence TEXT
  CHECK(reason_presence IS NULL OR (level IN ('high','critical') AND reason_presence IN ('provided','absent')));
--> statement-breakpoint
CREATE INDEX system_operation_controls_reason_presence
  ON system_operation_controls(reason_presence, recorded_at, id);
