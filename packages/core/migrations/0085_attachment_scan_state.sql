-- 添付の内容の検査の状態を、検査の表から添付の行へ移し、検査の表を無くす。検査を構成しない配備では、読む表が一つになる。
-- 検査の行の無い添付があれば scan_state が NULL になって、移行全体が止まる。検査の版の番号は残さない。添付の内容は
-- 変わらないので、行が読んだ時のままかを確かめれば、同時に付いた結果を上書きしない。
-- 掃除に失敗した時刻も持ち、失敗した行を後の回へ回す。
ALTER TABLE system_attachments ADD COLUMN scan_state TEXT NOT NULL DEFAULT 'pending'
  CHECK (scan_state IN ('pending', 'clean', 'infected', 'failed', 'unscanned'));
--> statement-breakpoint
ALTER TABLE system_attachments ADD COLUMN scan_reason_code TEXT
  CHECK (scan_reason_code IS NULL OR (scan_state <> 'pending' AND length(scan_reason_code) BETWEEN 1 AND 64
    AND scan_reason_code NOT GLOB '*[^a-z0-9_.-]*'));
--> statement-breakpoint
ALTER TABLE system_attachments ADD COLUMN scanned_at INTEGER
  CHECK ((scan_state = 'pending') = (scanned_at IS NULL));
--> statement-breakpoint
ALTER TABLE system_attachments ADD COLUMN purge_failed_at INTEGER;
--> statement-breakpoint
UPDATE system_attachments SET (scan_state, scan_reason_code, scanned_at) = (
  SELECT state, reason_code, CASE WHEN state = 'pending' THEN NULL ELSE updated_at END
  FROM system_attachment_scans WHERE attachment_id = system_attachments.id
);
--> statement-breakpoint
DROP TRIGGER system_attachment_scans_link_guard;
--> statement-breakpoint
DROP TRIGGER system_attachment_scans_reserve;
--> statement-breakpoint
DROP TABLE system_attachment_scans;
--> statement-breakpoint
-- pending から結果へ、failed と unscanned はやり直しの時だけ pending へ進める。clean と infected は変えない。
-- 付いた結果の理由と時刻だけを書き換えることも断る。
CREATE TRIGGER system_attachments_scan_transition BEFORE UPDATE OF scan_state, scan_reason_code, scanned_at ON system_attachments
WHEN (NEW.scan_state, NEW.scan_reason_code, NEW.scanned_at) IS NOT (OLD.scan_state, OLD.scan_reason_code, OLD.scanned_at) AND NOT (
  OLD.scan_state = 'pending' OR (OLD.scan_state IN ('failed', 'unscanned') AND NEW.scan_state = 'pending')
)
BEGIN SELECT raise(ABORT, 'attachment_scan_transition_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER system_attachments_scan_accepted BEFORE UPDATE OF status ON system_attachments
WHEN NEW.status = 'linked' AND OLD.status <> 'linked' AND NEW.scan_state NOT IN ('clean', 'unscanned')
BEGIN SELECT raise(ABORT, 'attachment_scan_not_accepted'); END;
