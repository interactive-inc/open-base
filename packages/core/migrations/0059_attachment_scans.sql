-- 添付の内容の検査（マルウェアの検査）の状態を添付ごとに一行で持つ。添付を予約した時に pending の行を作り、
-- 配備の検査器の結果で clean、infected、failed へ進める。検査器の無い配備が検査を構成しないと明示した設定の下では
-- unscanned にする。業務レコードへの紐付け（pending から linked）は clean か unscanned の添付だけに許す。
--
-- この移行より前に預かった添付は検査していないので unscanned にする。検査器を構成した配備は、検査をやり直して
-- pending から結果へ進める。
--> statement-breakpoint
CREATE TABLE system_attachment_scans (
  attachment_id TEXT PRIMARY KEY REFERENCES system_attachments(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN ('pending', 'clean', 'infected', 'failed', 'unscanned')),
  revision INTEGER NOT NULL CHECK (revision > 0),
  reason_code TEXT CHECK (reason_code IS NULL OR (length(reason_code) BETWEEN 1 AND 64 AND reason_code NOT GLOB '*[^a-z0-9_.-]*')),
  updated_at INTEGER NOT NULL CHECK (updated_at >= 0),
  CHECK (state <> 'pending' OR reason_code IS NULL)
);
--> statement-breakpoint
INSERT INTO system_attachment_scans (attachment_id, state, revision, reason_code, updated_at)
SELECT id, 'unscanned', 1, NULL, created_at FROM system_attachments;
--> statement-breakpoint
CREATE TRIGGER system_attachment_scans_reserve AFTER INSERT ON system_attachments
BEGIN
  INSERT INTO system_attachment_scans (attachment_id, state, revision, reason_code, updated_at)
  VALUES (NEW.id, 'pending', 1, NULL, NEW.created_at);
END;
--> statement-breakpoint
-- 行は添付の予約の時だけ作る。
CREATE TRIGGER system_attachment_scans_insert BEFORE INSERT ON system_attachment_scans
WHEN NEW.state <> 'pending' OR NEW.revision <> 1 OR NOT EXISTS (
  SELECT 1 FROM system_attachments WHERE id = NEW.attachment_id AND created_at = NEW.updated_at
)
BEGIN SELECT raise(ABORT, 'attachment_scan_insert_invalid'); END;
--> statement-breakpoint
-- pending から結果へ、failed と unscanned はやり直しの時だけ pending へ進める。clean と infected は変えない。
CREATE TRIGGER system_attachment_scans_transition BEFORE UPDATE ON system_attachment_scans
WHEN NEW.attachment_id IS NOT OLD.attachment_id
  OR NEW.revision <> OLD.revision + 1
  OR NEW.updated_at < OLD.updated_at
  OR NOT (
    (OLD.state = 'pending' AND NEW.state IN ('clean', 'infected', 'failed', 'unscanned'))
    OR (OLD.state IN ('failed', 'unscanned') AND NEW.state = 'pending')
  )
BEGIN SELECT raise(ABORT, 'attachment_scan_transition_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER system_attachment_scans_link_guard BEFORE UPDATE OF status ON system_attachments
WHEN NEW.status = 'linked' AND OLD.status <> 'linked' AND NOT EXISTS (
  SELECT 1 FROM system_attachment_scans WHERE attachment_id = NEW.id AND state IN ('clean', 'unscanned')
)
BEGIN SELECT raise(ABORT, 'attachment_scan_not_accepted'); END;
