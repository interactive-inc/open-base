-- 固定額を上限とする顧客契約。更新しても同じ契約IDに結んだ確定分を通算し、取消済みだけを除く。
CREATE INDEX order_contract ON order_catalog_revisions(json_extract(snapshot_json,'$.contract.id')) WHERE revision=1;
--> statement-breakpoint
CREATE TRIGGER order_contract_limit BEFORE INSERT ON order_catalog_revisions
WHEN NEW.revision=1 AND json_extract(NEW.snapshot_json,'$.contract.id') IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM contract_catalog_revisions c
    WHERE c.record_id=json_extract(NEW.snapshot_json,'$.contract.id')
      AND c.revision=json_extract(NEW.snapshot_json,'$.contract.revision')
      AND json_extract(c.snapshot_json,'$.pricing.limit_orders')=1
      AND (
        SELECT coalesce(sum(json_extract(o.snapshot_json,'$.agreement.total_minor')),0)
          > json_extract(c.snapshot_json,'$.pricing.amount_minor') - json_extract(NEW.snapshot_json,'$.agreement.total_minor')
          OR coalesce(min(json_extract(o.snapshot_json,'$.agreement.currency') IS json_extract(c.snapshot_json,'$.pricing.currency')),1)=0
        FROM order_catalog_revisions o
        WHERE o.revision=1 AND json_extract(o.snapshot_json,'$.contract.id')=c.record_id
          AND NOT EXISTS (SELECT 1 FROM order_catalog_revisions cancelled WHERE cancelled.record_id=o.record_id AND cancelled.revision=2)
      )
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:order_contract_limit'); END;
--> statement-breakpoint
CREATE INDEX inventory_issue_order ON inventory_movements(json_extract(snapshot_json,'$.order_id'));
--> statement-breakpoint
CREATE INDEX inventory_dispatch_order ON inventory_dispatch_revisions(json_extract(snapshot_json,'$.order_id'));
--> statement-breakpoint
-- 出荷の版が引当を外す。同じバッチで足す出庫で一度だけ数える。
CREATE VIEW inventory_order_claims AS
SELECT json_extract(m.snapshot_json,'$.order_id') AS order_id, m.record_id, m.revision,
  'issued' AS kind, line.value AS stock
FROM inventory_movements m, json_each(m.snapshot_json,'$.lines') line
WHERE json_extract(m.snapshot_json,'$.kind')='issue' AND json_extract(m.snapshot_json,'$.order_id') IS NOT NULL
UNION ALL
SELECT json_extract(d.snapshot_json,'$.order_id'), d.record_id, d.revision,
  'reserved', json_extract(d.snapshot_json,'$.stock')
FROM inventory_dispatch_revisions d
WHERE json_extract(d.snapshot_json,'$.status') IN ('reserved','instructed')
  AND json_extract(d.snapshot_json,'$.order_id') IS NOT NULL
  AND d.revision=(SELECT max(revision) FROM inventory_dispatch_revisions WHERE record_id=d.record_id);
--> statement-breakpoint
-- 明細を指定しなかった旧版も、商品を一行だけで受注した場合はその行に数える。
CREATE VIEW inventory_order_lines AS
SELECT claim.order_id, claim.record_id, claim.revision, claim.kind,
       json_extract(claim.stock,'$.quantity') AS quantity,
       json_extract(claim.stock,'$.unit') AS unit,
       line.key+1 AS line_number, json_extract(line.value,'$.quantity') AS ordered
FROM inventory_order_claims claim
JOIN inventory_item_revisions item ON item.record_id=json_extract(claim.stock,'$.item_id') AND item.revision=1
JOIN order_catalog_revisions o ON o.record_id=claim.order_id AND o.revision=1
LEFT JOIN json_each(o.snapshot_json,'$.agreement.lines') line
  ON json_extract(line.value,'$.offering_id')=json_extract(item.snapshot_json,'$.offering.id')
  AND CASE WHEN json_extract(claim.stock,'$.order_line') IS NOT NULL
      THEN line.key+1=json_extract(claim.stock,'$.order_line')
      ELSE NOT EXISTS (
        SELECT 1 FROM json_each(o.snapshot_json,'$.agreement.lines') other
        WHERE other.key<>line.key AND json_extract(other.value,'$.offering_id')=json_extract(item.snapshot_json,'$.offering.id')
      ) END;
--> statement-breakpoint
CREATE TRIGGER inventory_reservation_limit AFTER INSERT ON inventory_dispatch_revisions
WHEN json_extract(NEW.snapshot_json,'$.order_id') IS NOT NULL
  AND json_extract(NEW.snapshot_json,'$.status') IN ('reserved','instructed')
  AND EXISTS (SELECT 1 FROM inventory_order_lines WHERE order_id=json_extract(NEW.snapshot_json,'$.order_id')
              GROUP BY line_number HAVING line_number IS NULL OR max(ordered) IS NULL OR sum(quantity)>max(ordered) OR min(unit)<>max(unit))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_order_line_unavailable'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_issue_limit AFTER INSERT ON inventory_movements
WHEN json_extract(NEW.snapshot_json,'$.order_id') IS NOT NULL AND json_extract(NEW.snapshot_json,'$.kind')='issue'
  AND EXISTS (SELECT 1 FROM inventory_order_lines WHERE order_id=json_extract(NEW.snapshot_json,'$.order_id')
              GROUP BY line_number HAVING line_number IS NULL OR max(ordered) IS NULL OR sum(quantity)>max(ordered) OR min(unit)<>max(unit))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_order_line_unavailable'); END;
