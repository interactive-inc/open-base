-- 会社が請求書に付ける番号を、別の請求書と返還の請求書に重ねない。番号は同じ請求書の後の版にも書くので、版の表の一意索引
-- では守れない。索引は、番号で引く一覧と、重なりの確かめに使う。
CREATE INDEX invoice_number ON invoice_revisions(json_extract(snapshot_json, '$.number'), record_id);
--> statement-breakpoint
CREATE TRIGGER invoice_number_unique BEFORE INSERT ON invoice_revisions
WHEN EXISTS (
  SELECT 1 FROM invoice_revisions other
  WHERE json_extract(other.snapshot_json, '$.number') = json_extract(NEW.snapshot_json, '$.number')
    AND other.record_id != NEW.record_id
)
BEGIN SELECT raise(ABORT, 'invoice_number_taken'); END;
--> statement-breakpoint
-- 交付と取消で変えない項目に、番号を足す。
DROP TRIGGER invoice_content_fixed;
--> statement-breakpoint
CREATE TRIGGER invoice_content_fixed BEFORE INSERT ON invoice_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') IN ('issued', 'voided', 'discarded') AND NOT EXISTS (
  SELECT 1 FROM invoice_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.status') = CASE json_extract(NEW.snapshot_json, '$.status') WHEN 'voided' THEN 'issued' ELSE 'draft' END
    AND json_extract(previous.snapshot_json, '$.number') IS json_extract(NEW.snapshot_json, '$.number')
    AND json_extract(previous.snapshot_json, '$.counterparty') IS json_extract(NEW.snapshot_json, '$.counterparty')
    AND json_extract(previous.snapshot_json, '$.contact') IS json_extract(NEW.snapshot_json, '$.contact')
    AND json_extract(previous.snapshot_json, '$.basis') IS json_extract(NEW.snapshot_json, '$.basis')
    AND json_extract(previous.snapshot_json, '$.issued_on') IS json_extract(NEW.snapshot_json, '$.issued_on')
    AND json_extract(previous.snapshot_json, '$.due_on') IS json_extract(NEW.snapshot_json, '$.due_on')
    AND json_extract(previous.snapshot_json, '$.price_basis') IS json_extract(NEW.snapshot_json, '$.price_basis')
    AND json_extract(previous.snapshot_json, '$.lines') IS json_extract(NEW.snapshot_json, '$.lines')
    AND json_extract(previous.snapshot_json, '$.note') IS json_extract(NEW.snapshot_json, '$.note')
    AND json_extract(previous.snapshot_json, '$.issuer') IS json_extract(NEW.snapshot_json, '$.issuer')
    AND json_extract(previous.snapshot_json, '$.tax_result') IS json_extract(NEW.snapshot_json, '$.tax_result')
    AND json_extract(previous.snapshot_json, '$.total_minor') IS json_extract(NEW.snapshot_json, '$.total_minor')
)
BEGIN SELECT raise(ABORT, 'invoice_content_changed'); END;
