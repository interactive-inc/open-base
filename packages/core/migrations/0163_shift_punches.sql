DROP TRIGGER shift_no_overlap;
--> statement-breakpoint
-- 日をまたいだ未退勤に限り、後日の打刻を別の勤務として残す。
-- 先の勤務は訂正・取消とその取り下げだけを許し、重複したままではどちらも締められない。
CREATE TRIGGER shift_no_overlap BEFORE INSERT ON shift_catalog_revisions
WHEN json_extract(NEW.snapshot_json,'$.starts_at') IS NOT NULL
 AND json_extract(NEW.snapshot_json,'$.status') NOT IN ('cancelled','void')
 AND EXISTS (
 SELECT 1 FROM shift_catalog_revisions p
 WHERE json_extract(p.snapshot_json,'$.employee_id')=json_extract(NEW.snapshot_json,'$.employee_id')
 AND p.record_id<>NEW.record_id
 AND json_extract(p.snapshot_json,'$.starts_at')<coalesce(json_extract(NEW.snapshot_json,'$.ends_at'),'~')
 AND coalesce(json_extract(p.snapshot_json,'$.ends_at'),'~')>json_extract(NEW.snapshot_json,'$.starts_at')
 AND json_extract(p.snapshot_json,'$.status') NOT IN ('cancelled','void')
 AND p.revision=(SELECT max(revision) FROM shift_catalog_revisions WHERE record_id=p.record_id)
 AND NOT (
   (json_extract(p.snapshot_json,'$.status') IN ('working','break')
    AND json_extract(p.snapshot_json,'$.business_date')<json_extract(NEW.snapshot_json,'$.business_date')
    AND json_extract(p.snapshot_json,'$.starts_at')<json_extract(NEW.snapshot_json,'$.starts_at')
    AND json_extract(NEW.snapshot_json,'$.status') IN ('working','break','recorded'))
   OR
   (json_extract(NEW.snapshot_json,'$.status') IN ('working','break')
    AND json_extract(NEW.snapshot_json,'$.command.action') IN ('correct','void','withdraw')
    AND json_extract(p.snapshot_json,'$.business_date')>json_extract(NEW.snapshot_json,'$.business_date')
    AND json_extract(p.snapshot_json,'$.starts_at')>json_extract(NEW.snapshot_json,'$.starts_at')
    AND json_extract(p.snapshot_json,'$.status') IN ('working','break','recorded'))
 ))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
