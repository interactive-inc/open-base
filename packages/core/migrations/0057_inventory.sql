-- 在庫を加える。置き場の版、在庫の品目の版、入出庫、置き場と日ごとの棚卸の版を持つ。どれも追記だけで、更新と削除を
-- 拒む。入出庫を足すと、品目と置き場ごとの増減の行を inventory_entries に書き、その行で在庫の数を確かめる。負の在庫を
-- 拒む品目では、足した日から後のどの日の終わりにも在庫が負にならないことを確かめる。確定した棚卸は数えた日までの増減を
-- 締め、確定の版は数えた日の終わりの在庫が数えた数と一致するときだけ足せる。
CREATE TABLE inventory_location_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 200),
  CHECK (json_type(snapshot_json, '$.code') = 'null' OR (typeof(json_extract(snapshot_json, '$.code')) = 'text' AND length(json_extract(snapshot_json, '$.code')) BETWEEN 1 AND 50)),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'closed')),
  CHECK (typeof(json_extract(snapshot_json, '$.effective_on')) = 'text' AND length(json_extract(snapshot_json, '$.effective_on')) = 10),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TABLE inventory_item_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (length(json_extract(snapshot_json, '$.offering.id')) = 36),
  CHECK (json_type(snapshot_json, '$.offering.revision') = 'integer' AND json_extract(snapshot_json, '$.offering.revision') >= 1),
  CHECK (typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 200),
  CHECK (json_type(snapshot_json, '$.code') = 'null' OR (typeof(json_extract(snapshot_json, '$.code')) = 'text' AND length(json_extract(snapshot_json, '$.code')) BETWEEN 1 AND 100)),
  CHECK (
    typeof(json_extract(snapshot_json, '$.unit')) = 'text'
    AND length(json_extract(snapshot_json, '$.unit')) BETWEEN 1 AND 30
    AND json_extract(snapshot_json, '$.unit') GLOB '[a-z]*'
    AND json_extract(snapshot_json, '$.unit') NOT GLOB '*[^a-z0-9_]*'
  ),
  CHECK (json_extract(snapshot_json, '$.negative_on_hand') IN ('reject', 'allow')),
  CHECK (json_type(snapshot_json, '$.valuation_method') = 'null' OR json_extract(snapshot_json, '$.valuation_method') IN ('moving_average', 'total_average')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'discontinued')),
  CHECK (typeof(json_extract(snapshot_json, '$.effective_on')) = 'text' AND length(json_extract(snapshot_json, '$.effective_on')) = 10),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TABLE inventory_stocktake_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (length(json_extract(snapshot_json, '$.location_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.counted_on')) = 'text' AND length(json_extract(snapshot_json, '$.counted_on')) = 10),
  CHECK (json_extract(snapshot_json, '$.status') IN ('counting', 'fixed')),
  CHECK (json_type(snapshot_json, '$.lines') = 'array' AND json_array_length(snapshot_json, '$.lines') BETWEEN 0 AND 1000),
  CHECK (json_type(snapshot_json, '$.adjustment_id') = 'null' OR length(json_extract(snapshot_json, '$.adjustment_id')) = 36),
  CHECK ((json_extract(snapshot_json, '$.status') = 'fixed') IS (json_type(snapshot_json, '$.adjustment_id') IS NOT 'null')),
  CHECK (json_extract(snapshot_json, '$.status') = 'counting' OR json_array_length(snapshot_json, '$.lines') > 0),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TABLE inventory_movements (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision = 1),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS 0),
  CHECK (json_extract(snapshot_json, '$.kind') IN ('receipt', 'issue', 'transfer', 'adjustment')),
  CHECK (typeof(json_extract(snapshot_json, '$.effective_on')) = 'text' AND length(json_extract(snapshot_json, '$.effective_on')) = 10),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000),
  CHECK (json_type(snapshot_json, '$.evidence') = 'array' AND json_array_length(snapshot_json, '$.evidence') BETWEEN 0 AND 20),
  CHECK (json_type(snapshot_json, '$.lines') = 'array' AND json_array_length(snapshot_json, '$.lines') BETWEEN 1 AND 1000),
  CHECK (
    CASE json_extract(snapshot_json, '$.kind')
      WHEN 'transfer' THEN
        length(json_extract(snapshot_json, '$.from_location_id')) = 36
        AND length(json_extract(snapshot_json, '$.to_location_id')) = 36
        AND json_extract(snapshot_json, '$.from_location_id') != json_extract(snapshot_json, '$.to_location_id')
      ELSE coalesce(length(json_extract(snapshot_json, '$.location_id')) = 36, 0)
    END
  ),
  CHECK (json_extract(snapshot_json, '$.kind') != 'receipt' OR json_type(snapshot_json, '$.purchase_id') = 'null' OR length(json_extract(snapshot_json, '$.purchase_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.kind') != 'issue' OR json_type(snapshot_json, '$.order_id') = 'null' OR length(json_extract(snapshot_json, '$.order_id')) = 36),
  -- 調整は理由の区分を持ち、棚卸の差異だけが棚卸の識別子と版を持つ。
  CHECK (
    json_extract(snapshot_json, '$.kind') != 'adjustment' OR (
      json_extract(snapshot_json, '$.cause') IN ('count_difference', 'damage', 'loss', 'found', 'other')
      AND (json_extract(snapshot_json, '$.cause') = 'count_difference') IS (json_type(snapshot_json, '$.stocktake') IS 'object')
      AND (json_type(snapshot_json, '$.stocktake') = 'null' OR (
        length(json_extract(snapshot_json, '$.stocktake.id')) = 36
        AND json_type(snapshot_json, '$.stocktake.revision') = 'integer'
      ))
    )
  )
);
--> statement-breakpoint
CREATE TABLE inventory_entries (
  movement_id TEXT NOT NULL CHECK (length(movement_id) = 36),
  line_index INTEGER NOT NULL CHECK (line_index >= 0),
  kind TEXT NOT NULL CHECK (kind IN ('receipt', 'issue', 'transfer', 'adjustment')),
  item_id TEXT NOT NULL CHECK (length(item_id) = 36),
  location_id TEXT NOT NULL CHECK (length(location_id) = 36),
  effective_on TEXT NOT NULL CHECK (length(effective_on) = 10),
  quantity INTEGER NOT NULL CHECK (typeof(quantity) = 'integer' AND quantity != 0),
  unit TEXT NOT NULL,
  unit_cost_yen INTEGER CHECK (unit_cost_yen IS NULL OR (kind = 'receipt' AND unit_cost_yen >= 0)),
  stocktake_id TEXT CHECK (stocktake_id IS NULL OR (kind = 'adjustment' AND length(stocktake_id) = 36)),
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (movement_id, line_index, location_id)
);
--> statement-breakpoint
CREATE INDEX inventory_item_offering ON inventory_item_revisions(json_extract(snapshot_json, '$.offering.id'));
--> statement-breakpoint
CREATE INDEX inventory_stocktake_location ON inventory_stocktake_revisions(json_extract(snapshot_json, '$.location_id'), json_extract(snapshot_json, '$.counted_on'));
--> statement-breakpoint
CREATE INDEX inventory_entry_balance ON inventory_entries(item_id, location_id, effective_on);
--> statement-breakpoint
CREATE INDEX inventory_entry_location ON inventory_entries(location_id, effective_on);
--> statement-breakpoint
CREATE TRIGGER inventory_location_revision_append BEFORE INSERT ON inventory_location_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM inventory_location_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_location_revision_no_update BEFORE UPDATE ON inventory_location_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_location_revision_no_delete BEFORE DELETE ON inventory_location_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 有効日は前の版より前にしない。
CREATE TRIGGER inventory_location_effective_order BEFORE INSERT ON inventory_location_revisions
WHEN json_extract(NEW.snapshot_json, '$.effective_on') < coalesce((
  SELECT json_extract(snapshot_json, '$.effective_on') FROM inventory_location_revisions
  WHERE record_id = NEW.record_id ORDER BY revision DESC LIMIT 1
), '')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_location_effective_backward'); END;
--> statement-breakpoint
-- 閉鎖する版は、閉鎖する日から後の増減が無く、閉鎖する日の終わりにどの品目の在庫も0のときだけ足せる。
CREATE TRIGGER inventory_location_close BEFORE INSERT ON inventory_location_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'closed' AND (
  EXISTS (
    SELECT 1 FROM inventory_entries
    WHERE location_id = NEW.record_id AND effective_on >= json_extract(NEW.snapshot_json, '$.effective_on')
  ) OR EXISTS (
    SELECT 1 FROM inventory_entries
    WHERE location_id = NEW.record_id
    GROUP BY item_id HAVING sum(quantity) != 0
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_location_not_empty'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_item_revision_append BEFORE INSERT ON inventory_item_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM inventory_item_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_item_revision_no_update BEFORE UPDATE ON inventory_item_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_item_revision_no_delete BEFORE DELETE ON inventory_item_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 商品の識別子と単位は最初の版から変えず、有効日は前の版より前にしない。
CREATE TRIGGER inventory_item_revision_fixed BEFORE INSERT ON inventory_item_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM inventory_item_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.offering.id') IS json_extract(NEW.snapshot_json, '$.offering.id')
    AND json_extract(previous.snapshot_json, '$.unit') IS json_extract(NEW.snapshot_json, '$.unit')
    AND json_extract(previous.snapshot_json, '$.effective_on') <= json_extract(NEW.snapshot_json, '$.effective_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_item_identity_fixed'); END;
--> statement-breakpoint
-- 負の在庫を拒む版は、記録済みのどの日の終わりにも負の在庫が無いときだけ足せる。
CREATE TRIGGER inventory_item_negative BEFORE INSERT ON inventory_item_revisions
WHEN json_extract(NEW.snapshot_json, '$.negative_on_hand') = 'reject' AND EXISTS (
  SELECT 1 FROM inventory_entries later
  WHERE later.item_id = NEW.record_id AND (
    SELECT sum(earlier.quantity) FROM inventory_entries earlier
    WHERE earlier.item_id = later.item_id AND earlier.location_id = later.location_id
      AND earlier.effective_on <= later.effective_on
  ) < 0
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_on_hand_negative'); END;
--> statement-breakpoint
-- 取扱終了の版は、その日から後の入庫が無いときだけ足せる。
CREATE TRIGGER inventory_item_discontinued BEFORE INSERT ON inventory_item_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'discontinued' AND EXISTS (
  SELECT 1 FROM inventory_entries
  WHERE item_id = NEW.record_id AND kind = 'receipt'
    AND effective_on >= json_extract(NEW.snapshot_json, '$.effective_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_item_received_after_discontinued'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_stocktake_revision_append BEFORE INSERT ON inventory_stocktake_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM inventory_stocktake_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_stocktake_revision_no_update BEFORE UPDATE ON inventory_stocktake_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_stocktake_revision_no_delete BEFORE DELETE ON inventory_stocktake_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 置き場と数えた日は最初の版から変えず、確定した棚卸には確定の版だけを足す。
CREATE TRIGGER inventory_stocktake_fixed BEFORE INSERT ON inventory_stocktake_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM inventory_stocktake_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.location_id') IS json_extract(NEW.snapshot_json, '$.location_id')
    AND json_extract(previous.snapshot_json, '$.counted_on') IS json_extract(NEW.snapshot_json, '$.counted_on')
    AND (json_extract(previous.snapshot_json, '$.status') = 'counting' OR json_extract(NEW.snapshot_json, '$.status') = 'fixed')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_stocktake_fixed'); END;
--> statement-breakpoint
-- 同じ置き場と日の棚卸は一つだけ。置き場は記録されていなければならない。
CREATE TRIGGER inventory_stocktake_unique BEFORE INSERT ON inventory_stocktake_revisions
WHEN NEW.revision = 1 AND EXISTS (
  SELECT 1 FROM inventory_stocktake_revisions other
  WHERE other.record_id != NEW.record_id
    AND json_extract(other.snapshot_json, '$.location_id') = json_extract(NEW.snapshot_json, '$.location_id')
    AND json_extract(other.snapshot_json, '$.counted_on') = json_extract(NEW.snapshot_json, '$.counted_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_stocktake_duplicate'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_stocktake_location_known BEFORE INSERT ON inventory_stocktake_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM inventory_location_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.location_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_location_not_found'); END;
--> statement-breakpoint
-- 行は品目ごとに一つで、数えた数量は0以上の整数、単位は品目の単位。
CREATE TRIGGER inventory_stocktake_lines BEFORE INSERT ON inventory_stocktake_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE json_type(line.value, '$.counted_quantity') IS NOT 'integer'
    OR json_extract(line.value, '$.counted_quantity') < 0
    OR json_extract(line.value, '$.unit') IS NOT (
      SELECT json_extract(item.snapshot_json, '$.unit') FROM inventory_item_revisions item
      WHERE item.record_id = json_extract(line.value, '$.item_id') AND item.revision = 1
    )
) OR (
  SELECT count(DISTINCT json_extract(value, '$.item_id')) FROM json_each(NEW.snapshot_json, '$.lines')
) != json_array_length(NEW.snapshot_json, '$.lines')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_unit_mismatch'); END;
--> statement-breakpoint
-- 確定する版は、同じ置き場で後の日に確定した棚卸が無いときだけ足せる。
CREATE TRIGGER inventory_stocktake_superseded BEFORE INSERT ON inventory_stocktake_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'fixed' AND EXISTS (
  SELECT 1 FROM inventory_stocktake_revisions other
  WHERE other.record_id != NEW.record_id
    AND json_extract(other.snapshot_json, '$.status') = 'fixed'
    AND json_extract(other.snapshot_json, '$.location_id') = json_extract(NEW.snapshot_json, '$.location_id')
    AND json_extract(other.snapshot_json, '$.counted_on') > json_extract(NEW.snapshot_json, '$.counted_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_stocktake_superseded'); END;
--> statement-breakpoint
-- 確定する版は、数えた日の終わりの在庫が数えた数と一致するときだけ足せる。差異の調整は同じバッチで先に足す。
CREATE TRIGGER inventory_stocktake_balanced BEFORE INSERT ON inventory_stocktake_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'fixed' AND EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE json_extract(line.value, '$.counted_quantity') IS NOT coalesce((
    SELECT sum(entry.quantity) FROM inventory_entries entry
    WHERE entry.item_id = json_extract(line.value, '$.item_id')
      AND entry.location_id = json_extract(NEW.snapshot_json, '$.location_id')
      AND entry.effective_on <= json_extract(NEW.snapshot_json, '$.counted_on')
  ), 0)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_stocktake_unbalanced'); END;
--> statement-breakpoint
-- この版を指す差異の調整は、確定する版の調整の識別子を持ち、行の品目は棚卸の行に限る。
CREATE TRIGGER inventory_stocktake_adjustment BEFORE INSERT ON inventory_stocktake_revisions
WHEN EXISTS (
  SELECT 1 FROM inventory_movements movement
  WHERE json_extract(movement.snapshot_json, '$.stocktake.id') = NEW.record_id
    AND json_extract(movement.snapshot_json, '$.stocktake.revision') = NEW.revision
    AND (
      json_extract(NEW.snapshot_json, '$.status') != 'fixed'
      OR movement.record_id IS NOT json_extract(NEW.snapshot_json, '$.adjustment_id')
      OR EXISTS (
        SELECT 1 FROM json_each(movement.snapshot_json, '$.lines') adjusted
        WHERE NOT EXISTS (
          SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') counted
          WHERE json_extract(counted.value, '$.item_id') = json_extract(adjusted.value, '$.item_id')
        )
      )
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_stocktake_adjustment_mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_movement_no_update BEFORE UPDATE ON inventory_movements
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_movement_no_delete BEFORE DELETE ON inventory_movements
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 行は品目ごとに一つ。数量は0でない整数で、調整のほかは正。
CREATE TRIGGER inventory_movement_lines BEFORE INSERT ON inventory_movements
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE json_type(line.value, '$.quantity') IS NOT 'integer'
    OR json_extract(line.value, '$.quantity') = 0
    OR (json_extract(NEW.snapshot_json, '$.kind') != 'adjustment' AND json_extract(line.value, '$.quantity') < 0)
    OR length(json_extract(line.value, '$.item_id')) IS NOT 36
    OR typeof(json_extract(line.value, '$.unit')) IS NOT 'text'
    OR (
      json_extract(NEW.snapshot_json, '$.kind') = 'receipt'
      AND json_type(line.value, '$.unit_cost_yen') IS NOT 'null'
      AND (json_type(line.value, '$.unit_cost_yen') IS NOT 'integer' OR json_extract(line.value, '$.unit_cost_yen') < 0)
    )
) OR (
  SELECT count(DISTINCT json_extract(value, '$.item_id')) FROM json_each(NEW.snapshot_json, '$.lines')
) != json_array_length(NEW.snapshot_json, '$.lines')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_movement_lines_invalid'); END;
--> statement-breakpoint
-- 棚卸の差異の調整は、同じ置き場と数えた日の棚卸の、次に足す版だけを指し、一つの版を指す調整は一つだけ。
CREATE TRIGGER inventory_movement_stocktake BEFORE INSERT ON inventory_movements
WHEN json_type(NEW.snapshot_json, '$.stocktake') = 'object' AND (
  NOT EXISTS (
    SELECT 1 FROM inventory_stocktake_revisions stocktake
    WHERE stocktake.record_id = json_extract(NEW.snapshot_json, '$.stocktake.id') AND stocktake.revision = 1
      AND json_extract(stocktake.snapshot_json, '$.location_id') = json_extract(NEW.snapshot_json, '$.location_id')
      AND json_extract(stocktake.snapshot_json, '$.counted_on') = json_extract(NEW.snapshot_json, '$.effective_on')
  )
  OR json_extract(NEW.snapshot_json, '$.stocktake.revision') IS NOT (
    SELECT max(revision) + 1 FROM inventory_stocktake_revisions
    WHERE record_id = json_extract(NEW.snapshot_json, '$.stocktake.id')
  )
  OR EXISTS (
    SELECT 1 FROM inventory_movements other
    WHERE json_extract(other.snapshot_json, '$.stocktake.id') = json_extract(NEW.snapshot_json, '$.stocktake.id')
      AND json_extract(other.snapshot_json, '$.stocktake.revision') = json_extract(NEW.snapshot_json, '$.stocktake.revision')
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_stocktake_adjustment_mismatch'); END;
--> statement-breakpoint
-- 入出庫を品目と置き場ごとの増減の行に分ける。移動は出す置き場の減と入れる置き場の増の二行にする。
CREATE TRIGGER inventory_movement_entries AFTER INSERT ON inventory_movements
BEGIN
  INSERT INTO inventory_entries (
    movement_id, line_index, kind, item_id, location_id, effective_on, quantity, unit, unit_cost_yen, stocktake_id, recorded_at
  )
  SELECT
    NEW.record_id,
    line.key,
    json_extract(NEW.snapshot_json, '$.kind'),
    json_extract(line.value, '$.item_id'),
    coalesce(json_extract(NEW.snapshot_json, '$.location_id'), json_extract(NEW.snapshot_json, '$.from_location_id')),
    json_extract(NEW.snapshot_json, '$.effective_on'),
    CASE WHEN json_extract(NEW.snapshot_json, '$.kind') IN ('issue', 'transfer')
      THEN -json_extract(line.value, '$.quantity')
      ELSE json_extract(line.value, '$.quantity')
    END,
    json_extract(line.value, '$.unit'),
    CASE WHEN json_extract(NEW.snapshot_json, '$.kind') = 'receipt' THEN json_extract(line.value, '$.unit_cost_yen') END,
    json_extract(NEW.snapshot_json, '$.stocktake.id'),
    NEW.recorded_at
  FROM json_each(NEW.snapshot_json, '$.lines') line;
  INSERT INTO inventory_entries (
    movement_id, line_index, kind, item_id, location_id, effective_on, quantity, unit, unit_cost_yen, stocktake_id, recorded_at
  )
  SELECT
    NEW.record_id,
    line.key,
    'transfer',
    json_extract(line.value, '$.item_id'),
    json_extract(NEW.snapshot_json, '$.to_location_id'),
    json_extract(NEW.snapshot_json, '$.effective_on'),
    json_extract(line.value, '$.quantity'),
    json_extract(line.value, '$.unit'),
    NULL,
    NULL,
    NEW.recorded_at
  FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE json_extract(NEW.snapshot_json, '$.kind') = 'transfer';
END;
--> statement-breakpoint
CREATE TRIGGER inventory_entry_no_update BEFORE UPDATE ON inventory_entries
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_entry_no_delete BEFORE DELETE ON inventory_entries
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 増減の行は、記録した入出庫の行と同じ内容に限る。入出庫を足したtriggerのほかから書かせない。
CREATE TRIGGER inventory_entry_from_movement BEFORE INSERT ON inventory_entries
WHEN NOT EXISTS (
  SELECT 1 FROM inventory_movements movement
  WHERE movement.record_id = NEW.movement_id
    AND movement.recorded_at = NEW.recorded_at
    AND json_extract(movement.snapshot_json, '$.kind') = NEW.kind
    AND json_extract(movement.snapshot_json, '$.effective_on') = NEW.effective_on
    AND json_extract(movement.snapshot_json, '$.lines[' || NEW.line_index || '].item_id') = NEW.item_id
    AND json_extract(movement.snapshot_json, '$.lines[' || NEW.line_index || '].unit') = NEW.unit
    AND abs(json_extract(movement.snapshot_json, '$.lines[' || NEW.line_index || '].quantity')) = abs(NEW.quantity)
    AND NEW.location_id IN (
      json_extract(movement.snapshot_json, '$.location_id'),
      json_extract(movement.snapshot_json, '$.from_location_id'),
      json_extract(movement.snapshot_json, '$.to_location_id')
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_entry_without_movement'); END;
--> statement-breakpoint
-- 品目はその日に版があり、単位は品目の単位と同じで、入庫は取扱中の品目に限る。
CREATE TRIGGER inventory_entry_item BEFORE INSERT ON inventory_entries
BEGIN
  SELECT raise(ABORT, 'catalog_revision_conflict:inventory_item_not_effective')
  WHERE NOT EXISTS (
    SELECT 1 FROM inventory_item_revisions
    WHERE record_id = NEW.item_id AND json_extract(snapshot_json, '$.effective_on') <= NEW.effective_on
  );
  SELECT raise(ABORT, 'catalog_revision_conflict:inventory_unit_mismatch')
  WHERE NEW.unit IS NOT (
    SELECT json_extract(snapshot_json, '$.unit') FROM inventory_item_revisions
    WHERE record_id = NEW.item_id AND revision = 1
  );
  SELECT raise(ABORT, 'catalog_revision_conflict:inventory_item_discontinued')
  WHERE NEW.kind = 'receipt' AND (
    SELECT json_extract(snapshot_json, '$.status') FROM inventory_item_revisions
    WHERE record_id = NEW.item_id AND json_extract(snapshot_json, '$.effective_on') <= NEW.effective_on
    ORDER BY revision DESC LIMIT 1
  ) IS NOT 'active';
END;
--> statement-breakpoint
-- 置き場はその日に使用中に限る。
CREATE TRIGGER inventory_entry_location_active BEFORE INSERT ON inventory_entries
WHEN (
  SELECT json_extract(snapshot_json, '$.status') FROM inventory_location_revisions
  WHERE record_id = NEW.location_id AND json_extract(snapshot_json, '$.effective_on') <= NEW.effective_on
  ORDER BY revision DESC LIMIT 1
) IS NOT 'active'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_location_not_active'); END;
--> statement-breakpoint
-- 確定した棚卸が数えた日までの増減は締めている。自分の棚卸を指す訂正の調整だけを受け付ける。
CREATE TRIGGER inventory_entry_counted BEFORE INSERT ON inventory_entries
WHEN EXISTS (
  SELECT 1 FROM inventory_stocktake_revisions stocktake
  WHERE json_extract(stocktake.snapshot_json, '$.status') = 'fixed'
    AND json_extract(stocktake.snapshot_json, '$.location_id') = NEW.location_id
    AND json_extract(stocktake.snapshot_json, '$.counted_on') >= NEW.effective_on
    AND stocktake.record_id IS NOT NEW.stocktake_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_period_counted'); END;
--> statement-breakpoint
-- 負の在庫を拒む品目では、足した日から後のどの日の終わりにも、その置き場の在庫を負にしない。
CREATE TRIGGER inventory_entry_not_negative AFTER INSERT ON inventory_entries
WHEN (
  SELECT json_extract(snapshot_json, '$.negative_on_hand') FROM inventory_item_revisions
  WHERE record_id = NEW.item_id ORDER BY revision DESC LIMIT 1
) = 'reject' AND EXISTS (
  SELECT 1 FROM inventory_entries later
  WHERE later.item_id = NEW.item_id AND later.location_id = NEW.location_id
    AND later.effective_on >= NEW.effective_on
    AND (
      SELECT sum(earlier.quantity) FROM inventory_entries earlier
      WHERE earlier.item_id = NEW.item_id AND earlier.location_id = NEW.location_id
        AND earlier.effective_on <= later.effective_on
    ) < 0
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inventory_on_hand_negative'); END;
