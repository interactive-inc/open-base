-- 会社が見積書に付ける番号を、別の見積と重ねない。番号は同じ見積の後の版にも書くので、版の表の一意索引では守れない。
-- 索引は、番号で引く一覧と、重なりの確かめに使う。
CREATE INDEX quotation_number ON quotation_catalog_revisions(json_extract(snapshot_json, '$.number'), record_id);
--> statement-breakpoint
CREATE TRIGGER quotation_number_unique BEFORE INSERT ON quotation_catalog_revisions
WHEN EXISTS (
  SELECT 1 FROM quotation_catalog_revisions other
  WHERE json_extract(other.snapshot_json, '$.number') = json_extract(NEW.snapshot_json, '$.number')
    AND other.record_id != NEW.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:quotation_number_taken'); END;
