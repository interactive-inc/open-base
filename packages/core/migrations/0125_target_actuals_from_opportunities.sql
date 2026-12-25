-- 営業目標の実績を、受注の台帳でなく、受注の段階にいる商談から数える。見込みの写しは、実績に数えた商談の行を持つ。
CREATE TABLE _former_target_snapshot_revisions AS SELECT * FROM target_snapshot_revisions;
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
  CHECK (json_type(snapshot_json, '$.outlook.actual.lines') = 'array')
);
--> statement-breakpoint
-- 前の写しの合計と見込みの行は変えない。実績に数えた受注は、商談ごとに額をまとめて残す。前の写しは、その商談の版と期日を
-- 持っていないので空にする。
INSERT INTO target_snapshot_revisions (
  record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json
)
SELECT snapshot.record_id, snapshot.revision, snapshot.actor_account_id, snapshot.request_id,
  snapshot.idempotency_key, snapshot.recorded_at,
  json_set(
    json_remove(
      snapshot.snapshot_json,
      '$.outlook.forecast.ordered_count',
      '$.outlook.actual.other_currency_count',
      '$.outlook.actual.orders'
    ),
    '$.outlook.actual.unpriced_count', 0,
    '$.outlook.actual.lines',
    json((
      SELECT json_group_array(json_object(
        'opportunity_id', counted.opportunity_id,
        'opportunity_revision', NULL,
        'close_on', NULL,
        'amount_yen', counted.amount_yen
      ))
      FROM (
        SELECT json_extract(line.value, '$.opportunity_id') AS opportunity_id,
          sum(json_extract(line.value, '$.total_yen')) AS amount_yen
        FROM json_each(snapshot.snapshot_json, '$.outlook.actual.orders') line
        GROUP BY json_extract(line.value, '$.opportunity_id')
        ORDER BY json_extract(line.value, '$.opportunity_id')
      ) counted
    ))
  )
FROM _former_target_snapshot_revisions snapshot;
--> statement-breakpoint
DROP TABLE _former_target_snapshot_revisions;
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
