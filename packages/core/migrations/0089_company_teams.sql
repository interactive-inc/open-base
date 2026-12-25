-- 今日の部署の表に、持ち主が一員を決めるチームも置き、部署にもチームにも非公開の印を付けられるようにする。
-- 部署が無くなっても行を残す。下に置いたチームの親をたどれなくなると、非公開の範囲が外れるため。
ALTER TABLE company_units ADD COLUMN membership TEXT NOT NULL DEFAULT 'appointed'
  CHECK (membership IN ('appointed', 'chosen'));
--> statement-breakpoint
ALTER TABLE company_units ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1));
--> statement-breakpoint
ALTER TABLE company_units ADD COLUMN is_undisclosed INTEGER NOT NULL DEFAULT 0
  CHECK (is_undisclosed IN (0, 1) AND (is_undisclosed = 0 OR (is_private = 1 AND membership = 'chosen')));
--> statement-breakpoint
ALTER TABLE company_units ADD COLUMN is_charted INTEGER NOT NULL DEFAULT 1 CHECK (is_charted IN (0, 1));
--> statement-breakpoint
ALTER TABLE company_units ADD COLUMN purpose TEXT NOT NULL DEFAULT '' CHECK (length(purpose) <= 1000);
--> statement-breakpoint
ALTER TABLE company_units ADD COLUMN archived_at TEXT CHECK (archived_at IS NULL OR datetime(archived_at) IS NOT NULL);
--> statement-breakpoint
ALTER TABLE company_units ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1);
--> statement-breakpoint
DROP INDEX company_units_code_unique;
--> statement-breakpoint
CREATE UNIQUE INDEX company_units_code_unique ON company_units (code)
  WHERE membership = 'appointed' AND archived_at IS NULL;
--> statement-breakpoint
CREATE INDEX company_units_parent ON company_units (parent_id) WHERE parent_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE company_unit_members (
  unit_id TEXT NOT NULL REFERENCES company_units (id),
  account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 256),
  role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  records_by_default INTEGER NOT NULL DEFAULT 0 CHECK (records_by_default IN (0, 1)),
  added_at TEXT NOT NULL,
  added_by_account_id TEXT NOT NULL,
  PRIMARY KEY (unit_id, account_id)
);
--> statement-breakpoint
CREATE INDEX company_unit_members_account ON company_unit_members (account_id);
--> statement-breakpoint
CREATE UNIQUE INDEX company_unit_members_one_default ON company_unit_members (account_id)
  WHERE records_by_default = 1;
