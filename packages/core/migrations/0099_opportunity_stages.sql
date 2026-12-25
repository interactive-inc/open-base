-- 商談の段階を、会社が決める台帳にする。名前、終わりの種類（進行中、受注、失注）、確度、並び順を版で持つ。
CREATE TABLE opportunity_stage_revisions (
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
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1)
);
--> statement-breakpoint
-- これまで決まっていた五つの段階。商談か確度の記録がある会社だけ、行として移す。取消は失注の段階の一つになる。
CREATE TABLE _former_opportunity_stage (
  code TEXT PRIMARY KEY,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  outcome TEXT NOT NULL,
  position INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO _former_opportunity_stage (code, id, name, outcome, position) VALUES
  ('lead', '00000000-0000-4000-8000-000000000001', '見込み', 'open', 1),
  ('qualified', '00000000-0000-4000-8000-000000000002', '商談化', 'open', 2),
  ('negotiating', '00000000-0000-4000-8000-000000000003', '交渉中', 'open', 3),
  ('lost', '00000000-0000-4000-8000-000000000004', '失注', 'lost', 4),
  ('cancelled', '00000000-0000-4000-8000-000000000005', '取消', 'lost', 5);
--> statement-breakpoint
-- 確度は、最後に記録した期間の確度の、最新の版を写す。期間の確度が一つも無ければ0にする。
INSERT INTO opportunity_stage_revisions (
  record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json
)
SELECT former.id, 1, source.actor_account_id, source.request_id, former.id, source.recorded_at,
  json_object(
    'id', former.id,
    'expected_revision', 0,
    'name', former.name,
    'outcome', former.outcome,
    'probability', coalesce(json_extract(source.rates, '$.' || former.code), 0),
    'position', former.position,
    'status', 'active'
  )
FROM _former_opportunity_stage former
CROSS JOIN (
  SELECT 0 AS priority, actor_account_id, request_id, recorded_at,
    json_extract(snapshot_json, '$.rates') AS rates
  FROM target_probability_revisions current
  WHERE revision = (SELECT max(latest.revision) FROM target_probability_revisions latest WHERE latest.record_id = current.record_id)
  UNION ALL
  SELECT 1, actor_account_id, request_id, recorded_at, NULL FROM opportunity_catalog_revisions
  ORDER BY priority, recorded_at DESC LIMIT 1
) source;
--> statement-breakpoint
CREATE TRIGGER opportunity_stage_append BEFORE INSERT ON opportunity_stage_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM opportunity_stage_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER opportunity_stage_no_update BEFORE UPDATE ON opportunity_stage_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
-- 商談の版を、段階の識別子と、進行中の見込みの日にも終わった日にも使う期日に替える。
DROP TRIGGER opportunity_catalog_no_update;
--> statement-breakpoint
UPDATE opportunity_catalog_revisions SET snapshot_json = json_remove(
  json_set(
    json_insert(snapshot_json, '$.amount_yen', NULL),
    '$.stage_id', (
      SELECT former.id FROM _former_opportunity_stage former
      WHERE former.code = json_extract(snapshot_json, '$.stage')
    ),
    '$.close_on', json_extract(snapshot_json, '$.expected_close_on')
  ),
  '$.stage', '$.expected_close_on'
);
--> statement-breakpoint
CREATE TRIGGER opportunity_catalog_no_update BEFORE UPDATE ON opportunity_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE INDEX opportunity_stage ON opportunity_catalog_revisions(json_extract(snapshot_json, '$.stage_id'), record_id);
--> statement-breakpoint
CREATE INDEX opportunity_close_on ON opportunity_catalog_revisions(json_extract(snapshot_json, '$.close_on'));
--> statement-breakpoint
-- 商談と段階は互いを指したまま残る。無い段階を指す商談は足せず、商談のどれかの版が指す段階は消せない。
CREATE TRIGGER opportunity_stage_known BEFORE INSERT ON opportunity_catalog_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM opportunity_stage_revisions stage
  WHERE stage.record_id = json_extract(NEW.snapshot_json, '$.stage_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:opportunity_stage_unavailable'); END;
--> statement-breakpoint
CREATE TRIGGER opportunity_stage_no_delete BEFORE DELETE ON opportunity_stage_revisions
WHEN EXISTS (
  SELECT 1 FROM opportunity_catalog_revisions opportunity
  WHERE json_extract(opportunity.snapshot_json, '$.stage_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:opportunity_stage_referenced'); END;
--> statement-breakpoint
-- 見込みの写しは期間の確度を指さなくなる。数えた商談の行に、段階の識別子と名前を持たせ、使った確度と額は変えない。
CREATE TABLE _stage_target_snapshot_revisions AS SELECT * FROM target_snapshot_revisions;
--> statement-breakpoint
DROP TABLE target_snapshot_revisions;
--> statement-breakpoint
CREATE TABLE target_snapshot_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.target_id')) = 'text' AND length(json_extract(snapshot_json, '$.target_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.target_revision')) = 'integer' AND json_extract(snapshot_json, '$.target_revision') > 0),
  CHECK (typeof(json_extract(snapshot_json, '$.taken_by')) = 'text' AND length(json_extract(snapshot_json, '$.taken_by')) = 36),
  CHECK (json_extract(snapshot_json, '$.outlook.target.id') IS json_extract(snapshot_json, '$.target_id')),
  CHECK (json_extract(snapshot_json, '$.outlook.target.revision') IS json_extract(snapshot_json, '$.target_revision')),
  CHECK (json_type(snapshot_json, '$.outlook.forecast.lines') = 'array'),
  CHECK (json_type(snapshot_json, '$.outlook.actual.orders') = 'array')
);
--> statement-breakpoint
INSERT INTO target_snapshot_revisions (
  record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json
)
SELECT snapshot.record_id, snapshot.revision, snapshot.actor_account_id, snapshot.request_id,
  snapshot.idempotency_key, snapshot.recorded_at,
  json_set(
    json_remove(snapshot.snapshot_json, '$.outlook.probability'),
    '$.outlook.forecast.lines',
    (
      SELECT json_group_array(json_object(
        'opportunity_id', json_extract(line.value, '$.opportunity_id'),
        'opportunity_revision', json_extract(line.value, '$.opportunity_revision'),
        'stage_id', former.id,
        'stage_name', former.name,
        'close_on', json_extract(line.value, '$.expected_close_on'),
        'amount_yen', json_extract(line.value, '$.amount_yen'),
        'rate', json_extract(line.value, '$.rate'),
        'weighted_yen', json_extract(line.value, '$.weighted_yen')
      ))
      FROM json_each(snapshot.snapshot_json, '$.outlook.forecast.lines') line
      LEFT JOIN _former_opportunity_stage former ON former.code = json_extract(line.value, '$.stage')
    )
  )
FROM _stage_target_snapshot_revisions snapshot;
--> statement-breakpoint
DROP TABLE _stage_target_snapshot_revisions;
--> statement-breakpoint
DROP TABLE _former_opportunity_stage;
--> statement-breakpoint
CREATE INDEX target_snapshot_target ON target_snapshot_revisions(json_extract(snapshot_json, '$.target_id'));
--> statement-breakpoint
CREATE TRIGGER target_snapshot_current BEFORE INSERT ON target_snapshot_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM target_revisions target
  WHERE target.record_id = json_extract(NEW.snapshot_json, '$.target_id')
    AND target.revision = json_extract(NEW.snapshot_json, '$.target_revision')
    AND target.revision = (SELECT max(head.revision) FROM target_revisions head WHERE head.record_id = target.record_id)
    AND json_extract(target.snapshot_json, '$.status') = 'active'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:target_unavailable'); END;
--> statement-breakpoint
CREATE TRIGGER target_snapshot_no_update BEFORE UPDATE ON target_snapshot_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
-- 確度は段階が持つので、期間ごとの確度は消す。
DROP TABLE target_probability_revisions;
--> statement-breakpoint
-- 段階を決める権限を、初期の管理者のロールに付ける。root は managed で後から変更できないため、ほかの業務と同じく直接含める。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, 'opportunity:stage' FROM system_iam_roles WHERE key = 'company:root';
