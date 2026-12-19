CREATE TABLE company_account_employee_links (
  account_id TEXT PRIMARY KEY NOT NULL
    REFERENCES system_accounts(id) ON DELETE RESTRICT,
  employee_id TEXT NOT NULL
    REFERENCES company_employees(id) ON DELETE RESTRICT,
  CHECK (length(account_id) = 36 AND account_id NOT GLOB '*[^0-9a-f-]*' AND substr(account_id, 9, 1) = '-' AND substr(account_id, 14, 1) = '-' AND substr(account_id, 19, 1) = '-' AND substr(account_id, 24, 1) = '-' AND length(replace(account_id, '-', '')) = 32 AND substr(account_id, 15, 1) GLOB '[1-8]' AND substr(account_id, 20, 1) GLOB '[89ab]')
);

CREATE INDEX company_account_employee_links_employee_idx
  ON company_account_employee_links(employee_id);

CREATE UNIQUE INDEX company_account_employee_links_employee_uniq
  ON company_account_employee_links(employee_id);

