-- 受注明細を複数の請求書に分けても同じ数量は一度しか交付できない。
-- 旧版で番号を付けなかった明細は常に受注の全量。取消済みの範囲だけを再び使える。
DROP TRIGGER invoice_order_line_billed;
--> statement-breakpoint
CREATE TRIGGER invoice_order_line_billed BEFORE INSERT ON invoice_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'issued'
 AND json_extract(NEW.snapshot_json, '$.basis.type') = 'order'
 AND EXISTS (
   WITH requested AS MATERIALIZED (
     SELECT json_extract(value, '$.order_line') AS line,
       coalesce(json_extract(value, '$.order_start'), 1) AS start,
       json_extract(value, '$.quantity') AS quantity
     FROM json_each(NEW.snapshot_json, '$.lines')
   )
   SELECT 1 FROM invoice_revisions other
   JOIN json_each(other.snapshot_json, '$.lines') billed
   JOIN requested ON requested.line = json_extract(billed.value, '$.order_line')
   WHERE other.record_id != NEW.record_id
     AND json_extract(other.snapshot_json, '$.basis.order_id') = json_extract(NEW.snapshot_json, '$.basis.order_id')
     AND other.revision = (SELECT max(revision) FROM invoice_revisions WHERE record_id = other.record_id)
     AND json_extract(other.snapshot_json, '$.status') = 'issued'
     AND requested.start < coalesce(json_extract(billed.value, '$.order_start'), 1) + json_extract(billed.value, '$.quantity')
     AND coalesce(json_extract(billed.value, '$.order_start'), 1) < requested.start + requested.quantity
 )
BEGIN SELECT raise(ABORT, 'invoice_order_line_billed'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_payment_refunds BEFORE INSERT ON invoice_payment_revisions
WHEN json_type(NEW.snapshot_json, '$.refunds') IS NOT NULL AND (
  json_type(NEW.snapshot_json, '$.refunds') != 'array'
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.refunds')
    WHERE json_type(value, '$.amount_minor') IS NOT 'integer' OR json_extract(value, '$.amount_minor') <= 0
      OR coalesce(json_extract(value, '$.status'), '') NOT IN ('active', 'voided')
      OR (json_extract(NEW.snapshot_json, '$.status') = 'voided' AND json_extract(value, '$.status') = 'active')
  )
  OR json_extract(NEW.snapshot_json, '$.unapplied_minor') < 0
  OR json_extract(NEW.snapshot_json, '$.unapplied_minor') IS NOT (
    json_extract(NEW.snapshot_json, '$.amount_minor') - json_extract(NEW.snapshot_json, '$.allocated_minor') - (
      SELECT coalesce(sum(json_extract(value, '$.amount_minor')), 0) FROM json_each(NEW.snapshot_json, '$.refunds')
      WHERE json_extract(value, '$.status') = 'active'
    )
  )
)
BEGIN SELECT raise(ABORT, 'invoice_allocation_invalid'); END;
