-- 営業活動を、版を足さず今の行だけを持つ表に移す。活動が指す記録は別の表に並べ、商談の無い活動も置けるようにする。
CREATE TABLE activity_records (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  name TEXT NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('planned', 'done', 'cancelled')),
  outcome TEXT,
  owner_employee_id TEXT REFERENCES company_employees(id) ON DELETE RESTRICT,
  activity_on TEXT NOT NULL,
  starts_at TEXT,
  ends_at TEXT,
  location TEXT,
  created_by_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_by_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  updated_at TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  notes TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE activity_references (
  type TEXT NOT NULL,
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  activity_id TEXT NOT NULL REFERENCES activity_records(id) ON DELETE CASCADE,
  activity_on TEXT NOT NULL,
  status TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (type, record_id, activity_on, activity_id)
) WITHOUT ROWID;
--> statement-breakpoint
-- 前の日時の文字にある日付を、活動の日にする。会社の時間帯は表から分からないので、次に直したときに入口が決め直す。
INSERT INTO activity_records (
  id, revision, name, channel, status, activity_on, starts_at,
  created_by_account_id, created_at, updated_by_account_id, updated_at, idempotency_key, notes
)
SELECT latest.record_id, latest.revision,
  json_extract(latest.snapshot_json, '$.name'),
  json_extract(latest.snapshot_json, '$.channel'),
  CASE json_extract(latest.snapshot_json, '$.status') WHEN 'void' THEN 'cancelled' ELSE 'done' END,
  substr(json_extract(latest.snapshot_json, '$.occurred_at'), 1, 10),
  strftime('%Y-%m-%dT%H:%M:%fZ', json_extract(latest.snapshot_json, '$.occurred_at')),
  first.actor_account_id, first.recorded_at,
  latest.actor_account_id, latest.recorded_at, latest.idempotency_key,
  json_extract(latest.snapshot_json, '$.notes')
FROM activity_catalog_revisions latest
JOIN activity_catalog_revisions first ON first.record_id = latest.record_id AND first.revision = 1
WHERE latest.revision = (
  SELECT max(revision) FROM activity_catalog_revisions WHERE record_id = latest.record_id
);
--> statement-breakpoint
INSERT INTO activity_references (type, record_id, activity_id, activity_on, status, position)
SELECT 'opportunity', json_extract(latest.snapshot_json, '$.opportunity_id'), record.id, record.activity_on, record.status, 0
FROM activity_records record
JOIN activity_catalog_revisions latest ON latest.record_id = record.id AND latest.revision = record.revision;
--> statement-breakpoint
DROP TABLE activity_catalog_revisions;
--> statement-breakpoint
CREATE INDEX activity_records_day ON activity_records (activity_on, owner_employee_id, channel, status, outcome);
--> statement-breakpoint
CREATE INDEX activity_records_planned ON activity_records (activity_on, owner_employee_id) WHERE status = 'planned';
--> statement-breakpoint
CREATE INDEX activity_references_activity ON activity_references (activity_id);
