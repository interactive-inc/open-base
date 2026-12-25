-- 今日の会社の状態を、台帳から作り直す表に写す。写した日は会社の行の projected_on が持ち、null の間は台帳から読む。
-- 従業員の表は多くの表が参照するので作り直さず、列の名前を変えて足す。値は最初の変更か定期の処理が埋める。
ALTER TABLE company_organizations ADD COLUMN projected_on TEXT
  CHECK (projected_on IS NULL OR date(projected_on) IS projected_on);
--> statement-breakpoint
DROP INDEX company_employees_employee_code_uniq;
--> statement-breakpoint
ALTER TABLE company_employees RENAME COLUMN official_name TO name;
--> statement-breakpoint
ALTER TABLE company_employees RENAME COLUMN employee_code TO code;
--> statement-breakpoint
ALTER TABLE company_employees ADD COLUMN account_id TEXT;
--> statement-breakpoint
ALTER TABLE company_employees ADD COLUMN status TEXT NOT NULL DEFAULT 'inactive'
  CHECK (status IN ('active', 'leave', 'retired', 'inactive'));
--> statement-breakpoint
ALTER TABLE company_employees ADD COLUMN employment_id TEXT;
--> statement-breakpoint
ALTER TABLE company_employees ADD COLUMN removed_at TEXT
  CHECK (removed_at IS NULL OR (status = 'inactive' AND code IS NULL AND account_id IS NULL));
--> statement-breakpoint
CREATE UNIQUE INDEX company_employees_code_unique ON company_employees (code);
--> statement-breakpoint
CREATE UNIQUE INDEX company_employees_account_id_unique ON company_employees (account_id);
--> statement-breakpoint
CREATE INDEX company_employees_status ON company_employees (status, code);
--> statement-breakpoint
CREATE TABLE company_units (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) BETWEEN 1 AND 128),
  code TEXT NOT NULL CHECK (length(code) BETWEEN 1 AND 64 AND trim(code) = code),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  kind TEXT NOT NULL CHECK (kind IN ('COMPANY', 'DIVISION', 'DEPARTMENT', 'TEAM', 'OTHER')),
  parent_id TEXT REFERENCES company_units (id) CHECK (parent_id IS NULL OR parent_id <> id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX company_units_code_unique ON company_units (code);
--> statement-breakpoint
CREATE TABLE company_assignments (
  employee_id TEXT NOT NULL REFERENCES company_employees (id),
  unit_id TEXT NOT NULL REFERENCES company_units (id),
  type TEXT NOT NULL CHECK (type IN ('primary', 'concurrent')),
  position TEXT CHECK (position IS NULL OR length(position) BETWEEN 1 AND 200),
  PRIMARY KEY (employee_id, unit_id, type)
);
--> statement-breakpoint
CREATE UNIQUE INDEX company_assignments_one_primary ON company_assignments (employee_id) WHERE type = 'primary';
--> statement-breakpoint
CREATE INDEX company_assignments_unit ON company_assignments (unit_id);
--> statement-breakpoint
CREATE TABLE company_reporting_lines (
  employee_id TEXT NOT NULL REFERENCES company_employees (id),
  unit_id TEXT NOT NULL REFERENCES company_units (id),
  manager_employee_id TEXT NOT NULL REFERENCES company_employees (id),
  PRIMARY KEY (employee_id, unit_id, manager_employee_id),
  CHECK (employee_id <> manager_employee_id)
);
--> statement-breakpoint
CREATE INDEX company_reporting_lines_manager ON company_reporting_lines (manager_employee_id);
--> statement-breakpoint
CREATE TABLE company_external_accounts (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) BETWEEN 1 AND 255),
  employee_id TEXT NOT NULL REFERENCES company_employees (id),
  provider TEXT NOT NULL CHECK (length(provider) BETWEEN 1 AND 64),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 255),
  workspace TEXT,
  handle TEXT,
  display_name TEXT,
  url TEXT
);
--> statement-breakpoint
CREATE INDEX company_external_accounts_employee ON company_external_accounts (employee_id, provider, subject);
--> statement-breakpoint
CREATE INDEX company_resource_revisions_person_lookup_idx
  ON company_resource_revisions (organization_id, json_extract(attributes_json, '$.personId'), resource_type)
  WHERE json_extract(attributes_json, '$.personId') IS NOT NULL;
