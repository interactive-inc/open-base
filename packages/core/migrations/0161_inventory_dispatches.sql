-- 引当と出荷の版。現在の引当数は最新の版だけから、実在庫は既存の増減だけから求める。
CREATE TABLE inventory_dispatch_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 3),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('reserved','instructed','shipped','released'), 0)),
  CHECK (length(json_extract(snapshot_json, '$.effective_on')) IS 10),
  CHECK (length(json_extract(snapshot_json, '$.stock.item_id')) IS 36),
  CHECK (length(json_extract(snapshot_json, '$.stock.location_id')) IS 36),
  CHECK (json_type(snapshot_json, '$.stock.quantity') IS 'integer' AND json_extract(snapshot_json, '$.stock.quantity') BETWEEN 1 AND 1000000000000),
  CHECK (json_type(snapshot_json, '$.stock.unit') IS 'text'),
  CHECK (json_type(snapshot_json, '$.reason') IS 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000),
  CHECK (json_type(snapshot_json, '$.order_id') IS 'null' OR length(json_extract(snapshot_json, '$.order_id')) IS 36),
  CHECK (CASE json_extract(snapshot_json, '$.status') WHEN 'shipped' THEN length(json_extract(snapshot_json, '$.movement_id')) IS 36 ELSE json_type(snapshot_json, '$.movement_id') IS 'null' END)
);
--> statement-breakpoint
CREATE INDEX inventory_dispatch_stock ON inventory_dispatch_revisions (
  json_extract(snapshot_json, '$.stock.item_id'), json_extract(snapshot_json, '$.stock.location_id')
);
--> statement-breakpoint
CREATE TRIGGER inventory_dispatch_no_update BEFORE UPDATE ON inventory_dispatch_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_dispatch_no_delete BEFORE DELETE ON inventory_dispatch_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 旧い記録はロットも製造番号も無い在庫。移動の両側は必ず同じ入出庫の行を指す。
CREATE VIEW inventory_traced_entries AS
SELECT e.*,
  json_extract(m.snapshot_json, '$.lines[' || e.line_index || '].lot_number') AS lot_number,
  json_extract(m.snapshot_json, '$.lines[' || e.line_index || '].serial_number') AS serial_number,
  json_extract(m.snapshot_json, '$.lines[' || e.line_index || '].expires_on') AS expires_on
FROM inventory_entries e JOIN inventory_movements m ON m.record_id = e.movement_id AND m.revision = 1;
--> statement-breakpoint
CREATE VIEW inventory_reservations AS
SELECT json_extract(d.snapshot_json, '$.stock.item_id') AS item_id,
       json_extract(d.snapshot_json, '$.stock.location_id') AS location_id,
       json_extract(d.snapshot_json, '$.stock.lot_number') AS lot_number,
       json_extract(d.snapshot_json, '$.stock.serial_number') AS serial_number,
       json_extract(d.snapshot_json, '$.stock.quantity') AS quantity
FROM inventory_dispatch_revisions d
WHERE json_extract(d.snapshot_json, '$.status') IN ('reserved', 'instructed')
  AND NOT EXISTS (SELECT 1 FROM inventory_dispatch_revisions newer WHERE newer.record_id = d.record_id AND newer.revision > d.revision);
--> statement-breakpoint
CREATE VIEW inventory_stock_balances AS
SELECT e.item_id, e.location_id, e.lot_number, e.serial_number, e.expires_on, e.unit,
  sum(e.quantity) AS quantity,
  coalesce((SELECT sum(r.quantity) FROM inventory_reservations r
    WHERE r.item_id = e.item_id AND r.location_id = e.location_id
      AND r.lot_number IS e.lot_number AND r.serial_number IS e.serial_number), 0) AS reserved
FROM inventory_traced_entries e
GROUP BY e.item_id, e.location_id, e.lot_number, e.serial_number, e.expires_on, e.unit;
--> statement-breakpoint
-- 版の順序と引当対象を固定する。出荷と解除はどちらか一度だけ。
CREATE TRIGGER inventory_dispatch_transition BEFORE INSERT ON inventory_dispatch_revisions
WHEN (NEW.revision = 1 AND json_extract(NEW.snapshot_json, '$.status') != 'reserved')
 OR (NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM inventory_dispatch_revisions p
  WHERE p.record_id = NEW.record_id AND p.revision = NEW.revision - 1
    AND json_extract(p.snapshot_json, '$.stock') = json_extract(NEW.snapshot_json, '$.stock')
    AND json_extract(p.snapshot_json, '$.order_id') IS json_extract(NEW.snapshot_json, '$.order_id')
    AND json_extract(p.snapshot_json, '$.effective_on') <= json_extract(NEW.snapshot_json, '$.effective_on')
    AND CASE json_extract(p.snapshot_json, '$.status')
      WHEN 'reserved' THEN json_extract(NEW.snapshot_json, '$.status') IN ('instructed','released')
      WHEN 'instructed' THEN json_extract(NEW.snapshot_json, '$.status') IN ('shipped','released')
      ELSE 0 END
 ))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_dispatch_transition'); END;
--> statement-breakpoint
-- 取消と競合したときも既に無効な受注では出荷しない。引当の解除は残す。
CREATE TRIGGER inventory_dispatch_order_confirmed BEFORE INSERT ON inventory_dispatch_revisions
WHEN json_extract(NEW.snapshot_json, '$.order_id') IS NOT NULL
  AND json_extract(NEW.snapshot_json, '$.status') != 'released'
  AND (SELECT json_extract(snapshot_json, '$.status') FROM order_catalog_revisions
       WHERE record_id = json_extract(NEW.snapshot_json, '$.order_id')
       ORDER BY revision DESC LIMIT 1) IS NOT 'confirmed'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_order_unavailable'); END;
--> statement-breakpoint
-- 引当を経ない出庫でも、保存前に取り消された受注を使わせない。
CREATE TRIGGER inventory_issue_order_confirmed BEFORE INSERT ON inventory_movements
WHEN json_extract(NEW.snapshot_json, '$.kind') = 'issue'
  AND json_extract(NEW.snapshot_json, '$.order_id') IS NOT NULL
  AND (SELECT json_extract(snapshot_json, '$.status') FROM order_catalog_revisions
       WHERE record_id = json_extract(NEW.snapshot_json, '$.order_id')
       ORDER BY revision DESC LIMIT 1) IS NOT 'confirmed'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_order_unavailable'); END;
--> statement-breakpoint
-- 異なるロット、個体、番号なしの残数を相殺して置き場を閉鎖してはいけない。
CREATE TRIGGER inventory_location_close_trace BEFORE INSERT ON inventory_location_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'closed'
  AND EXISTS (SELECT 1 FROM inventory_stock_balances
    WHERE location_id = NEW.record_id AND (quantity != 0 OR reserved != 0))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_location_not_empty'); END;
--> statement-breakpoint
-- 閉鎖前の日付で入庫を記録しても、現在使えない置き場では引当を解除することだけができる。
CREATE TRIGGER inventory_dispatch_location_active BEFORE INSERT ON inventory_dispatch_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') != 'released'
  AND (SELECT json_extract(snapshot_json, '$.status') FROM inventory_location_revisions
       WHERE record_id = json_extract(NEW.snapshot_json, '$.stock.location_id')
         AND json_extract(snapshot_json, '$.effective_on') <= json_extract(NEW.snapshot_json, '$.effective_on')
       ORDER BY revision DESC LIMIT 1) IS NOT 'active'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_location_not_active'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_dispatch_available BEFORE INSERT ON inventory_dispatch_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') != 'released'
 AND NOT EXISTS (
   SELECT 1 FROM inventory_stock_balances b
   WHERE b.item_id = json_extract(NEW.snapshot_json, '$.stock.item_id')
     AND b.location_id = json_extract(NEW.snapshot_json, '$.stock.location_id')
     AND b.unit = json_extract(NEW.snapshot_json, '$.stock.unit')
     AND b.lot_number IS json_extract(NEW.snapshot_json, '$.stock.lot_number')
     AND b.serial_number IS json_extract(NEW.snapshot_json, '$.stock.serial_number')
     AND b.expires_on IS json_extract(NEW.snapshot_json, '$.stock.expires_on')
     AND (b.expires_on IS NULL OR b.expires_on >= json_extract(NEW.snapshot_json, '$.effective_on'))
     AND b.quantity >= b.reserved + CASE WHEN NEW.revision = 1 THEN json_extract(NEW.snapshot_json, '$.stock.quantity') ELSE 0 END
 )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_unavailable'); END;
--> statement-breakpoint
-- 同じ品目のロットの期限、製造番号のロットと期限は倉庫をまたいで固定する。
CREATE TRIGGER inventory_movement_trace BEFORE INSERT ON inventory_movements
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE (json_extract(line.value, '$.serial_number') IS NOT NULL AND abs(json_extract(line.value, '$.quantity')) != 1)
    OR (json_extract(line.value, '$.expires_on') IS NOT NULL AND (
      (json_extract(line.value, '$.lot_number') IS NULL AND json_extract(line.value, '$.serial_number') IS NULL)
      OR (json_extract(NEW.snapshot_json, '$.kind') = 'issue' AND json_extract(line.value, '$.expires_on') < json_extract(NEW.snapshot_json, '$.effective_on'))
    ))
    OR ((json_extract(line.value, '$.lot_number') IS NOT NULL OR json_extract(line.value, '$.serial_number') IS NOT NULL)
      AND EXISTS (
        SELECT 1 FROM inventory_traced_entries e WHERE e.item_id = json_extract(line.value, '$.item_id')
        AND (
          (e.lot_number = json_extract(line.value, '$.lot_number') AND e.expires_on IS NOT json_extract(line.value, '$.expires_on'))
          OR (e.serial_number = json_extract(line.value, '$.serial_number') AND (
            e.lot_number IS NOT json_extract(line.value, '$.lot_number')
            OR e.expires_on IS NOT json_extract(line.value, '$.expires_on')
            OR (e.kind = 'receipt' AND json_extract(NEW.snapshot_json, '$.kind') = 'receipt')
          ))
        )
      ))
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_trace_mismatch'); END;
--> statement-breakpoint
-- 引当のある在庫を、通常の出庫、移動、遡及、棚卸のいずれも使い込めない。
CREATE TRIGGER inventory_entry_reservations AFTER INSERT ON inventory_entries
WHEN NEW.quantity < 0 AND EXISTS (
  SELECT 1 FROM inventory_reservations WHERE item_id = NEW.item_id AND location_id = NEW.location_id
) AND EXISTS (
  SELECT 1 FROM inventory_stock_balances b WHERE b.item_id = NEW.item_id AND b.location_id = NEW.location_id
    AND b.reserved > 0 AND b.quantity < b.reserved
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_reserved'); END;
--> statement-breakpoint
-- 追跡する在庫はほかのロットや番号なしの在庫と相殺させない。遡及時も日末の残数を調べる。
CREATE TRIGGER inventory_entry_trace_balance AFTER INSERT ON inventory_entries
WHEN EXISTS (
  SELECT 1 FROM inventory_traced_entries e WHERE e.item_id = NEW.item_id AND e.location_id = NEW.location_id
    AND (e.lot_number IS NOT NULL OR e.serial_number IS NOT NULL)
)
BEGIN
  SELECT raise(ABORT, 'catalog_revision_conflict:inventory_trace_negative')
  WHERE EXISTS (
    SELECT 1 FROM (
      SELECT e.effective_on, sum(sum(e.quantity)) OVER (PARTITION BY e.lot_number, e.serial_number ORDER BY e.effective_on) AS balance
      FROM inventory_traced_entries e WHERE e.item_id = NEW.item_id AND e.location_id = NEW.location_id
      GROUP BY e.lot_number, e.serial_number, e.effective_on
    ) WHERE effective_on >= NEW.effective_on AND balance < 0
  );
  SELECT raise(ABORT, 'catalog_revision_conflict:inventory_serial_duplicate')
  WHERE NEW.quantity > 0 AND EXISTS (
    SELECT 1 FROM (
      SELECT e.effective_on, sum(sum(e.quantity)) OVER (ORDER BY e.effective_on) AS balance
      FROM inventory_traced_entries e
      WHERE e.item_id = NEW.item_id AND e.serial_number = (
        SELECT serial_number FROM inventory_traced_entries WHERE movement_id = NEW.movement_id
          AND line_index = NEW.line_index AND location_id = NEW.location_id
      )
      GROUP BY e.effective_on
    ) WHERE effective_on >= NEW.effective_on AND balance > 1
  );
END;
