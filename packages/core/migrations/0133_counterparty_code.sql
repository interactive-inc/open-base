-- 取引先に、会社が付ける番号を置く。番号から取引先を引く索引と、二つの取引先の最新の版が同じ番号を持つことを断るtriggerを足す。直すか
-- 消して手放した番号は、別の取引先が使える。番号は版のJSONに入るので、版の行と表の形は変えない。
CREATE INDEX counterparty_code ON counterparty_catalog_revisions(json_extract(snapshot_json, '$.code'));
--> statement-breakpoint
CREATE TRIGGER counterparty_code_unique BEFORE INSERT ON counterparty_catalog_revisions
WHEN EXISTS (
  SELECT 1 FROM counterparty_catalog_revisions other
  WHERE json_extract(other.snapshot_json, '$.code') = json_extract(NEW.snapshot_json, '$.code')
    AND other.record_id != NEW.record_id
    AND other.revision = (SELECT max(v.revision) FROM counterparty_catalog_revisions v WHERE v.record_id = other.record_id)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:counterparty_code_taken'); END;
