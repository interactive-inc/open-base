-- 割当のある案件は各版で受注を確かめる。受注を取り消した後も案件の取消は妨げない。
CREATE TRIGGER project_order_confirmed BEFORE INSERT ON project_revisions
WHEN json_extract(NEW.snapshot_json, '$.allocation.order_id') IS NOT NULL
  AND json_extract(NEW.snapshot_json, '$.status') IS NOT 'cancelled'
  AND (SELECT json_extract(snapshot_json, '$.status') FROM order_catalog_revisions
       WHERE record_id = json_extract(NEW.snapshot_json, '$.allocation.order_id')
       ORDER BY revision DESC LIMIT 1) IS NOT 'confirmed'
BEGIN SELECT raise(ABORT, 'order_reference_invalid'); END;
--> statement-breakpoint
-- 取消の確認後に割当が確定した場合も、取り消していない案件が一つでもあれば断る。
CREATE TRIGGER order_not_allocated BEFORE INSERT ON order_catalog_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'cancelled'
  AND EXISTS (SELECT 1 FROM project_current
              WHERE json_extract(snapshot_json, '$.allocation.order_id') = NEW.record_id
                AND json_extract(snapshot_json, '$.status') <> 'cancelled')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:order_allocated'); END;
--> statement-breakpoint
-- 受注を取り消した後も、下書きの破棄と交付済みの請求書の取消はできる。
CREATE TRIGGER invoice_order_confirmed BEFORE INSERT ON invoice_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') IN ('draft', 'issued')
  AND json_extract(NEW.snapshot_json, '$.basis.type') = 'order'
  AND (SELECT json_extract(snapshot_json, '$.status') FROM order_catalog_revisions
       WHERE record_id = json_extract(NEW.snapshot_json, '$.basis.order_id')
       ORDER BY revision DESC LIMIT 1) IS NOT 'confirmed'
BEGIN SELECT raise(ABORT, 'invoice_order_mismatch'); END;
