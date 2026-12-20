-- 株主名簿を加える。株式の種類の版、名簿の記載の版、社外の人物か組織との結び付けの版、株式の異動、閲覧と謄写の
-- 請求の版を持つ。どれも追記だけで、更新と削除を拒む。異動は有効日の順にだけ足し、持株が負になる異動と、種類の持株の
-- 合計が有効日の発行済みの総数と合わない異動を拒む。
CREATE TABLE shareholder_class_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 100),
  CHECK (json_type(snapshot_json, '$.issued_shares') = 'integer' AND json_extract(snapshot_json, '$.issued_shares') BETWEEN 0 AND 1000000000000),
  CHECK (typeof(json_extract(snapshot_json, '$.effective_on')) = 'text' AND length(json_extract(snapshot_json, '$.effective_on')) = 10),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TRIGGER shareholder_class_revision_append BEFORE INSERT ON shareholder_class_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM shareholder_class_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER shareholder_class_revision_no_update BEFORE UPDATE ON shareholder_class_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER shareholder_class_revision_no_delete BEFORE DELETE ON shareholder_class_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE shareholder_revisions (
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
  CHECK (json_extract(snapshot_json, '$.kind') IN ('individual', 'corporation')),
  CHECK (typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 300),
  CHECK (typeof(json_extract(snapshot_json, '$.address')) = 'text' AND length(json_extract(snapshot_json, '$.address')) BETWEEN 1 AND 500),
  CHECK (typeof(json_extract(snapshot_json, '$.effective_on')) = 'text' AND length(json_extract(snapshot_json, '$.effective_on')) = 10),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TRIGGER shareholder_revision_append BEFORE INSERT ON shareholder_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM shareholder_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER shareholder_revision_no_update BEFORE UPDATE ON shareholder_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER shareholder_revision_no_delete BEFORE DELETE ON shareholder_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 区分は最初の版から変えず、有効日は前の版より前にしない。
CREATE TRIGGER shareholder_revision_fixed BEFORE INSERT ON shareholder_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM shareholder_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.kind') IS json_extract(NEW.snapshot_json, '$.kind')
    AND json_extract(previous.snapshot_json, '$.effective_on') <= json_extract(NEW.snapshot_json, '$.effective_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:shareholder_kind_fixed'); END;
--> statement-breakpoint
CREATE TABLE shareholder_link_revisions (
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
  CHECK (json_extract(snapshot_json, '$.shareholder_id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (json_type(snapshot_json, '$.subject') = 'null' OR (
    json_extract(snapshot_json, '$.subject.type') = 'person' AND length(json_extract(snapshot_json, '$.subject.person_id')) = 36
  ) OR (
    json_extract(snapshot_json, '$.subject.type') = 'organization' AND length(json_extract(snapshot_json, '$.subject.organization_id')) = 36
  )),
  CHECK (json_extract(snapshot_json, '$.evidence') IN ('document', 'meeting', 'call', 'self_declared', 'corporate_number', 'other')),
  CHECK (typeof(json_extract(snapshot_json, '$.evidence_note')) = 'text' AND length(json_extract(snapshot_json, '$.evidence_note')) BETWEEN 1 AND 500),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE INDEX shareholder_link_subject ON shareholder_link_revisions(json_extract(snapshot_json, '$.subject'));
--> statement-breakpoint
CREATE TRIGGER shareholder_link_revision_append BEFORE INSERT ON shareholder_link_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM shareholder_link_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER shareholder_link_revision_no_update BEFORE UPDATE ON shareholder_link_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER shareholder_link_revision_no_delete BEFORE DELETE ON shareholder_link_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER shareholder_link_known BEFORE INSERT ON shareholder_link_revisions
WHEN NOT EXISTS (SELECT 1 FROM shareholder_revisions WHERE record_id = NEW.record_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:shareholder_not_found'); END;
--> statement-breakpoint
CREATE TABLE shareholder_movements (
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
  CHECK (json_extract(snapshot_json, '$.kind') IN ('transfer', 'issuance', 'cancellation', 'split', 'consolidation', 'other')),
  CHECK (typeof(json_extract(snapshot_json, '$.effective_on')) = 'text' AND length(json_extract(snapshot_json, '$.effective_on')) = 10),
  CHECK (json_type(snapshot_json, '$.lines') = 'array' AND json_array_length(snapshot_json, '$.lines') BETWEEN 1 AND 1000),
  CHECK (json_type(snapshot_json, '$.evidence') = 'array' AND json_array_length(snapshot_json, '$.evidence') BETWEEN 1 AND 20),
  CHECK (json_type(snapshot_json, '$.decision') = 'null' OR (
    typeof(json_extract(snapshot_json, '$.decision.decided_on')) = 'text'
    AND typeof(json_extract(snapshot_json, '$.decision.decided_by')) = 'text'
    AND typeof(json_extract(snapshot_json, '$.decision.reference')) = 'text'
  ))
);
--> statement-breakpoint
CREATE INDEX shareholder_movement_effective ON shareholder_movements(json_extract(snapshot_json, '$.effective_on'));
--> statement-breakpoint
CREATE TRIGGER shareholder_movement_no_update BEFORE UPDATE ON shareholder_movements
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER shareholder_movement_no_delete BEFORE DELETE ON shareholder_movements
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 行は株主と種類の組ごとに一つで、株式の数は0でない整数。
CREATE TRIGGER shareholder_movement_lines BEFORE INSERT ON shareholder_movements
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE json_type(line.value, '$.shares') IS NOT 'integer'
    OR json_extract(line.value, '$.shares') = 0
    OR length(json_extract(line.value, '$.shareholder_id')) IS NOT 36
    OR length(json_extract(line.value, '$.class_id')) IS NOT 36
) OR (
  SELECT count(DISTINCT json_extract(value, '$.shareholder_id') || ':' || json_extract(value, '$.class_id'))
  FROM json_each(NEW.snapshot_json, '$.lines')
) != json_array_length(NEW.snapshot_json, '$.lines')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:shareholder_movement_kind_invalid'); END;
--> statement-breakpoint
-- 行の株主と種類は記録されていなければならない。
CREATE TRIGGER shareholder_movement_known BEFORE INSERT ON shareholder_movements
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE NOT EXISTS (SELECT 1 FROM shareholder_revisions WHERE record_id = json_extract(line.value, '$.shareholder_id'))
    OR NOT EXISTS (SELECT 1 FROM shareholder_class_revisions WHERE record_id = json_extract(line.value, '$.class_id'))
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:shareholder_not_found'); END;
--> statement-breakpoint
-- どの株主の持株も負にしない。異動は有効日の順にだけ足すので、記録済みのすべての行の合計で確かめる。
CREATE TRIGGER shareholder_movement_not_negative BEFORE INSERT ON shareholder_movements
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE json_extract(line.value, '$.shares') + coalesce((
    SELECT sum(json_extract(held.value, '$.shares'))
    FROM shareholder_movements recorded, json_each(recorded.snapshot_json, '$.lines') held
    WHERE json_extract(held.value, '$.shareholder_id') = json_extract(line.value, '$.shareholder_id')
      AND json_extract(held.value, '$.class_id') = json_extract(line.value, '$.class_id')
  ), 0) < 0
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:shareholder_holding_negative'); END;
--> statement-breakpoint
-- 触れた種類の持株の合計は、有効日に有効な種類の版の発行済みの総数と一致させる。
CREATE TRIGGER shareholder_movement_class_total BEFORE INSERT ON shareholder_movements
WHEN EXISTS (
  SELECT 1 FROM (
    SELECT DISTINCT json_extract(value, '$.class_id') AS class_id FROM json_each(NEW.snapshot_json, '$.lines')
  ) touched
  WHERE coalesce((
    SELECT json_extract(share_class.snapshot_json, '$.issued_shares') FROM shareholder_class_revisions share_class
    WHERE share_class.record_id = touched.class_id
      AND json_extract(share_class.snapshot_json, '$.effective_on') <= json_extract(NEW.snapshot_json, '$.effective_on')
    ORDER BY share_class.revision DESC LIMIT 1
  ), -1) IS NOT coalesce((
    SELECT sum(json_extract(held.value, '$.shares'))
    FROM shareholder_movements recorded, json_each(recorded.snapshot_json, '$.lines') held
    WHERE json_extract(held.value, '$.class_id') = touched.class_id
  ), 0) + (
    SELECT sum(json_extract(own.value, '$.shares')) FROM json_each(NEW.snapshot_json, '$.lines') own
    WHERE json_extract(own.value, '$.class_id') = touched.class_id
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:shareholder_class_total_mismatch'); END;
--> statement-breakpoint
-- 有効日は記録済みの異動の最後の有効日より前にしない。
CREATE TRIGGER shareholder_movement_order BEFORE INSERT ON shareholder_movements
WHEN json_extract(NEW.snapshot_json, '$.effective_on') < coalesce((
  SELECT max(json_extract(snapshot_json, '$.effective_on')) FROM shareholder_movements
), '')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:shareholder_movement_out_of_order'); END;
--> statement-breakpoint
-- 有効日は前の版より前にせず、記録済みの異動の最後の有効日より前にもしない。
CREATE TRIGGER shareholder_class_effective_order BEFORE INSERT ON shareholder_class_revisions
WHEN json_extract(NEW.snapshot_json, '$.effective_on') < coalesce((
  SELECT json_extract(snapshot_json, '$.effective_on') FROM shareholder_class_revisions
  WHERE record_id = NEW.record_id ORDER BY revision DESC LIMIT 1
), '')
OR json_extract(NEW.snapshot_json, '$.effective_on') < coalesce((
  SELECT max(json_extract(snapshot_json, '$.effective_on')) FROM shareholder_movements
), '')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:shareholder_class_effective_backward'); END;
--> statement-breakpoint
CREATE TABLE shareholder_inspection_revisions (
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
  CHECK (json_extract(snapshot_json, '$.requester.type') IN ('shareholder', 'creditor', 'other')),
  CHECK (typeof(json_extract(snapshot_json, '$.requester.name')) = 'text' AND length(json_extract(snapshot_json, '$.requester.name')) BETWEEN 1 AND 300),
  CHECK (json_type(snapshot_json, '$.kinds') = 'array' AND json_array_length(snapshot_json, '$.kinds') BETWEEN 1 AND 2),
  CHECK (typeof(json_extract(snapshot_json, '$.stated_reason')) = 'text' AND length(json_extract(snapshot_json, '$.stated_reason')) BETWEEN 1 AND 3000),
  CHECK (typeof(json_extract(snapshot_json, '$.received_on')) = 'text' AND length(json_extract(snapshot_json, '$.received_on')) = 10),
  CHECK (json_extract(snapshot_json, '$.status') IN ('received', 'complied', 'refused')),
  -- 応じたか拒んだ版だけが対応した日を持ち、拒んだ版だけが125条3項の事由を一つ持つ。
  CHECK ((json_extract(snapshot_json, '$.status') = 'received') IS (json_type(snapshot_json, '$.responded_on') IS 'null')),
  CHECK (json_type(snapshot_json, '$.responded_on') = 'null' OR json_extract(snapshot_json, '$.responded_on') >= json_extract(snapshot_json, '$.received_on')),
  CHECK (
    CASE json_extract(snapshot_json, '$.status')
      WHEN 'refused' THEN coalesce(json_extract(snapshot_json, '$.refusal_reason') IN (
        'purpose_other_than_rights',
        'obstruction_or_common_interest',
        'selling_information',
        'sold_information_within_two_years'
      ), 0)
      ELSE json_type(snapshot_json, '$.refusal_reason') IS 'null'
    END
  )
);
--> statement-breakpoint
CREATE TRIGGER shareholder_inspection_revision_append BEFORE INSERT ON shareholder_inspection_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM shareholder_inspection_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER shareholder_inspection_revision_no_update BEFORE UPDATE ON shareholder_inspection_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER shareholder_inspection_revision_no_delete BEFORE DELETE ON shareholder_inspection_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 応じたか拒んだ請求には版を足さず、請求者、請求の種類、理由、受け付けた日は最初の版から変えない。
CREATE TRIGGER shareholder_inspection_fixed BEFORE INSERT ON shareholder_inspection_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM shareholder_inspection_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.status') = 'received'
    AND json_extract(previous.snapshot_json, '$.requester') IS json_extract(NEW.snapshot_json, '$.requester')
    AND json_extract(previous.snapshot_json, '$.kinds') IS json_extract(NEW.snapshot_json, '$.kinds')
    AND json_extract(previous.snapshot_json, '$.stated_reason') IS json_extract(NEW.snapshot_json, '$.stated_reason')
    AND json_extract(previous.snapshot_json, '$.received_on') IS json_extract(NEW.snapshot_json, '$.received_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:shareholder_inspection_content_fixed'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["shareholder:read","shareholder:personal:read","shareholder:write","shareholder:link","shareholder:movement","shareholder:inspection"]') permission
WHERE role.key = 'company:root';
