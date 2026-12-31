-- 最後の期日が検索の開始日以降の依頼だけを読み、該当する期日があるかを確かめる。
CREATE INDEX payment_request_last_due ON payment_request_revisions(
  coalesce(json_extract(snapshot_json, '$.installments[#-1].due_on'), json_extract(snapshot_json, '$.due_on'))
);
--> statement-breakpoint
CREATE TRIGGER payment_request_installments BEFORE INSERT ON payment_request_revisions
WHEN json_type(NEW.snapshot_json, '$.installments') IS NOT NULL AND (
  json_type(NEW.snapshot_json,'$.installments') IS NOT 'array'
  OR json_array_length(NEW.snapshot_json,'$.installments') < 2
  OR json_extract(NEW.snapshot_json,'$.installments[0].due_on') IS NOT json_extract(NEW.snapshot_json,'$.due_on')
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json,'$.installments')
    WHERE json_type(value,'$.amount_minor') IS NOT 'integer' OR json_extract(value,'$.amount_minor') <= 0
  )
  OR (SELECT sum(json_extract(value,'$.amount_minor')) FROM json_each(NEW.snapshot_json,'$.installments'))
     IS NOT json_extract(NEW.snapshot_json,'$.amount_minor')
)
BEGIN SELECT raise(ABORT,'payment_request_installments_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER purchase_payment_parts BEFORE INSERT ON purchase_catalog_revisions
WHEN json_type(NEW.snapshot_json,'$.payment.parts') IS NOT NULL AND (
  json_type(NEW.snapshot_json,'$.payment.parts') IS NOT 'array'
  OR json_array_length(NEW.snapshot_json,'$.payment.parts') = 0
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json,'$.payment.parts')
    WHERE json_extract(value,'$.method') = 'promissory_note'
      OR json_type(value,'$.amount_minor') IS NOT 'integer' OR json_extract(value,'$.amount_minor') <= 0
  )
  OR json_extract(NEW.snapshot_json,'$.payment.amount_minor') > json_extract(NEW.snapshot_json,'$.total_minor')
  OR (SELECT sum(json_extract(value,'$.amount_minor')) FROM json_each(NEW.snapshot_json,'$.payment.parts'))
     IS NOT json_extract(NEW.snapshot_json,'$.payment.amount_minor')
)
BEGIN SELECT raise(ABORT,'purchase_payment_parts_invalid'); END;
