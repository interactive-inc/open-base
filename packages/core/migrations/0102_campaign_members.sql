-- キャンペーンの名簿。相手（リードか社外の人物）ごとに一行を持ち、版を足さず今の行だけを書き換える。
CREATE TABLE campaign_members (
  type TEXT NOT NULL,
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  campaign_id TEXT NOT NULL CHECK (length(campaign_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  status TEXT NOT NULL,
  responded_on TEXT,
  assignee_employee_id TEXT REFERENCES company_employees(id) ON DELETE RESTRICT,
  created_by_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_by_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  updated_at TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  PRIMARY KEY (type, record_id, campaign_id)
) WITHOUT ROWID;
--> statement-breakpoint
-- キャンペーンの名簿を状態ごとに読み、人数と反応の数を、行の本体を読まずに数える。
CREATE INDEX campaign_members_campaign ON campaign_members (campaign_id, status, record_id, responded_on);
