-- 会社の記録のIDをUUIDに限らず、空白を含まない文字にする。人の台帳のIDは1から128文字、資源のIDは1から255文字。
-- 断る文字は、アプリが空白とみなす文字の全部で、番号の 45（ハイフン）は範囲を表す。
-- 雇用形態に契約（CONTRACT）と業務委託（CONTRACTOR）を足す。CHECK は後から変えられないので、表を作り直して行を戻し、
-- 付いていた索引とtriggerを同じ名前と中身で作り直す。写せない行があれば、移行全体が止まって元のまま残る。
-- 雇用の属性は、雇用の表を消すときに一緒に消えるので、先に取り分けて戻す。
PRAGMA defer_foreign_keys = ON;
--> statement-breakpoint
CREATE TABLE _stage_company_employees AS SELECT * FROM company_employees;
--> statement-breakpoint
CREATE TABLE _stage_company_employments AS SELECT * FROM company_employments;
--> statement-breakpoint
CREATE TABLE _stage_company_employment_attributes AS SELECT * FROM company_employment_attributes;
--> statement-breakpoint
CREATE TABLE _stage_company_organization_units AS SELECT * FROM company_organization_units;
--> statement-breakpoint
CREATE TABLE _stage_company_employee_lifecycle_revisions AS SELECT * FROM company_employee_lifecycle_revisions;
--> statement-breakpoint
CREATE TABLE _stage_company_organization_resource_bindings AS SELECT * FROM company_organization_resource_bindings;
--> statement-breakpoint
CREATE TABLE _stage_company_account_employee_resource_bindings AS SELECT * FROM company_account_employee_resource_bindings;
--> statement-breakpoint
CREATE TABLE _stage_company_assignment_resource_bindings AS SELECT * FROM company_assignment_resource_bindings;
--> statement-breakpoint
CREATE TABLE _stage_company_responsibility_resource_bindings AS SELECT * FROM company_responsibility_resource_bindings;
--> statement-breakpoint
CREATE TABLE _stage_company_personnel_reporting_bindings AS SELECT * FROM company_personnel_reporting_bindings;
--> statement-breakpoint
DROP TABLE company_personnel_reporting_bindings;
--> statement-breakpoint
DROP TABLE company_responsibility_resource_bindings;
--> statement-breakpoint
DROP TABLE company_assignment_resource_bindings;
--> statement-breakpoint
DROP TABLE company_account_employee_resource_bindings;
--> statement-breakpoint
DROP TABLE company_organization_resource_bindings;
--> statement-breakpoint
DROP TABLE company_employee_lifecycle_revisions;
--> statement-breakpoint
DROP TABLE company_organization_units;
--> statement-breakpoint
DROP TABLE company_employment_attributes;
--> statement-breakpoint
DROP TABLE company_employments;
--> statement-breakpoint
DROP TABLE company_employees;
--> statement-breakpoint
CREATE TABLE company_employees (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id TEXT UNIQUE,
  official_name TEXT NOT NULL
    CHECK (length(official_name) BETWEEN 1 AND 200 AND trim(official_name) = official_name),
  employee_code TEXT
    CHECK (
      employee_code IS NULL OR (
        length(employee_code) BETWEEN 1 AND 64 AND trim(employee_code) = employee_code
      )
    ),
  email TEXT
    CHECK (email IS NULL OR (length(email) BETWEEN 1 AND 320 AND trim(email) = email)),
  phone TEXT
    CHECK (phone IS NULL OR (length(phone) BETWEEN 1 AND 64 AND trim(phone) = phone)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
    CHECK (updated_at >= created_at),
  CHECK (length(id) BETWEEN 1 AND 128 AND id NOT GLOB '*[' || char(9, 45, 13, 32, 160, 5760, 8192, 45, 8202, 8232, 8233, 8239, 8287, 12288, 65279) || ']*')
);
--> statement-breakpoint
CREATE TABLE company_employments (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id TEXT UNIQUE,
  employee_id TEXT NOT NULL
    REFERENCES company_employees(id) ON DELETE RESTRICT,
  contract_name TEXT NOT NULL
    CHECK (length(contract_name) BETWEEN 1 AND 200 AND trim(contract_name) = contract_name),
  employment_type TEXT NOT NULL
    CHECK (employment_type IN ('FULL_TIME', 'CONTRACT', 'PART_TIME', 'CONTRACTOR')),
  hire_date TEXT NOT NULL,
  status TEXT NOT NULL
    CHECK (status IN ('ACTIVE', 'ON_LEAVE', 'TERMINATED')),
  termination_date TEXT,
  created_at INTEGER NOT NULL
    CHECK (created_at >= 0),
  updated_at INTEGER NOT NULL
    CHECK (updated_at >= created_at),
  CHECK (termination_date IS NULL OR hire_date <= termination_date),
  CHECK (length(id) BETWEEN 1 AND 128 AND id NOT GLOB '*[' || char(9, 45, 13, 32, 160, 5760, 8192, 45, 8202, 8232, 8233, 8239, 8287, 12288, 65279) || ']*')
);
--> statement-breakpoint
CREATE TABLE company_employment_attributes (
  id TEXT PRIMARY KEY NOT NULL,
  employment_id TEXT NOT NULL
    REFERENCES company_employments(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  position INTEGER NOT NULL
    CHECK (position >= 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
    CHECK (updated_at >= created_at),
  CHECK (length(id) = 36 AND id NOT GLOB '*[^0-9a-f-]*' AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND length(replace(id, '-', '')) = 32 AND substr(id, 15, 1) GLOB '[1-8]' AND substr(id, 20, 1) GLOB '[89ab]')
);
--> statement-breakpoint
CREATE TABLE company_organization_units (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id TEXT UNIQUE,
  created_at INTEGER NOT NULL CHECK (created_at >= 0),
  CHECK (length(id) BETWEEN 1 AND 128 AND id NOT GLOB '*[' || char(9, 45, 13, 32, 160, 5760, 8192, 45, 8202, 8232, 8233, 8239, 8287, 12288, 65279) || ']*')
);
--> statement-breakpoint
CREATE TABLE company_employee_lifecycle_revisions (
  employee_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_at INTEGER NOT NULL,
  CHECK (length(employee_id) BETWEEN 1 AND 128 AND employee_id NOT GLOB '*[' || char(9, 45, 13, 32, 160, 5760, 8192, 45, 8202, 8232, 8233, 8239, 8287, 12288, 65279) || ']*')
);
--> statement-breakpoint
CREATE TABLE company_organization_resource_bindings (
  organization_unit_id TEXT PRIMARY KEY NOT NULL REFERENCES company_organization_units(id) ON DELETE RESTRICT,
  organization_id TEXT NOT NULL REFERENCES company_organizations(id) ON DELETE RESTRICT CHECK (organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d'),
  recorded_at INTEGER NOT NULL CHECK (recorded_at >= 0),
  CHECK (length(organization_unit_id) BETWEEN 1 AND 128 AND organization_unit_id NOT GLOB '*[' || char(9, 45, 13, 32, 160, 5760, 8192, 45, 8202, 8232, 8233, 8239, 8287, 12288, 65279) || ']*')
);
--> statement-breakpoint
CREATE TABLE company_account_employee_resource_bindings (
  resource_id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL DEFAULT 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d' CHECK (organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d'),
  resource_type TEXT NOT NULL DEFAULT 'account-employee-link' CHECK (resource_type = 'account-employee-link'),
  account_id TEXT NOT NULL UNIQUE REFERENCES system_accounts(id) ON DELETE RESTRICT,
  employee_id TEXT NOT NULL UNIQUE REFERENCES company_employees(id) ON DELETE RESTRICT,
  recorded_at INTEGER NOT NULL CHECK (recorded_at >= 0),
  FOREIGN KEY (organization_id, resource_type, resource_id)
    REFERENCES company_resource_heads(organization_id, resource_type, resource_id) ON DELETE RESTRICT,
  CHECK (length(resource_id) BETWEEN 1 AND 255 AND resource_id NOT GLOB '*[' || char(9, 45, 13, 32, 160, 5760, 8192, 45, 8202, 8232, 8233, 8239, 8287, 12288, 65279) || ']*')
);
--> statement-breakpoint
CREATE TABLE company_assignment_resource_bindings (
  resource_id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES company_organizations(id) ON DELETE RESTRICT CHECK (organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d'),
  employee_id TEXT NOT NULL REFERENCES company_employees(id) ON DELETE RESTRICT,
  resource_revision INTEGER NOT NULL CHECK (resource_revision >= 1),
  recorded_at INTEGER NOT NULL CHECK (recorded_at >= 0),
  CHECK (length(resource_id) BETWEEN 1 AND 255 AND resource_id NOT GLOB '*[' || char(9, 45, 13, 32, 160, 5760, 8192, 45, 8202, 8232, 8233, 8239, 8287, 12288, 65279) || ']*')
);
--> statement-breakpoint
CREATE TABLE company_responsibility_resource_bindings (
  resource_id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES company_organizations(id) ON DELETE RESTRICT CHECK (organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d'),
  employee_id TEXT NOT NULL REFERENCES company_employees(id) ON DELETE RESTRICT,
  employment_id TEXT NOT NULL REFERENCES company_employments(id) ON DELETE RESTRICT,
  organization_unit_id TEXT NOT NULL REFERENCES company_organization_units(id) ON DELETE RESTRICT,
  responsibility_type TEXT NOT NULL CHECK (length(responsibility_type) BETWEEN 1 AND 100),
  responsibility_id TEXT NOT NULL,
  authority_scope_id TEXT NOT NULL,
  resource_revision INTEGER NOT NULL CHECK (resource_revision >= 1),
  recorded_at INTEGER NOT NULL CHECK (recorded_at >= 0),
  CHECK (length(resource_id) BETWEEN 1 AND 255 AND resource_id NOT GLOB '*[' || char(9, 45, 13, 32, 160, 5760, 8192, 45, 8202, 8232, 8233, 8239, 8287, 12288, 65279) || ']*')
);
--> statement-breakpoint
CREATE TABLE company_personnel_reporting_bindings (
  resource_id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL DEFAULT 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d' CHECK (organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d'),
  resource_type TEXT NOT NULL DEFAULT 'reporting-relation' CHECK (resource_type = 'reporting-relation'),
  employee_id TEXT NOT NULL REFERENCES company_employees(id) ON DELETE RESTRICT,
  employment_id TEXT NOT NULL REFERENCES company_employments(id) ON DELETE RESTRICT,
  organization_unit_id TEXT NOT NULL REFERENCES company_organization_units(id) ON DELETE RESTRICT,
  assignment_type TEXT NOT NULL CHECK (assignment_type IN ('PRIMARY', 'CONCURRENT')),
  recorded_by_action_id TEXT REFERENCES company_personnel_actions(id) ON DELETE RESTRICT,
  recorded_by_adoption_id TEXT REFERENCES company_assignment_resource_adoptions(command_id) ON DELETE RESTRICT,
  CHECK ((recorded_by_action_id IS NULL) != (recorded_by_adoption_id IS NULL)),
  UNIQUE (employee_id, employment_id, organization_unit_id, assignment_type),
  FOREIGN KEY (organization_id, resource_type, resource_id)
    REFERENCES company_resource_heads(organization_id, resource_type, resource_id) ON DELETE RESTRICT,
  CHECK (length(resource_id) BETWEEN 1 AND 255 AND resource_id NOT GLOB '*[' || char(9, 45, 13, 32, 160, 5760, 8192, 45, 8202, 8232, 8233, 8239, 8287, 12288, 65279) || ']*')
);
--> statement-breakpoint
INSERT INTO company_employees (id, legacy_id, official_name, employee_code, email, phone, created_at, updated_at) SELECT id, legacy_id, official_name, employee_code, email, phone, created_at, updated_at FROM _stage_company_employees;
--> statement-breakpoint
INSERT INTO company_employments (id, legacy_id, employee_id, contract_name, employment_type, hire_date, status, termination_date, created_at, updated_at) SELECT id, legacy_id, employee_id, contract_name, employment_type, hire_date, status, termination_date, created_at, updated_at FROM _stage_company_employments;
--> statement-breakpoint
INSERT INTO company_employment_attributes (id, employment_id, key, value, position, created_at, updated_at) SELECT id, employment_id, key, value, position, created_at, updated_at FROM _stage_company_employment_attributes;
--> statement-breakpoint
INSERT INTO company_organization_units (id, legacy_id, created_at) SELECT id, legacy_id, created_at FROM _stage_company_organization_units;
--> statement-breakpoint
INSERT INTO company_employee_lifecycle_revisions (employee_id, revision, updated_at) SELECT employee_id, revision, updated_at FROM _stage_company_employee_lifecycle_revisions;
--> statement-breakpoint
INSERT INTO company_organization_resource_bindings (organization_unit_id, organization_id, recorded_at) SELECT organization_unit_id, organization_id, recorded_at FROM _stage_company_organization_resource_bindings;
--> statement-breakpoint
INSERT INTO company_account_employee_resource_bindings (resource_id, organization_id, resource_type, account_id, employee_id, recorded_at) SELECT resource_id, organization_id, resource_type, account_id, employee_id, recorded_at FROM _stage_company_account_employee_resource_bindings;
--> statement-breakpoint
INSERT INTO company_assignment_resource_bindings (resource_id, organization_id, employee_id, resource_revision, recorded_at) SELECT resource_id, organization_id, employee_id, resource_revision, recorded_at FROM _stage_company_assignment_resource_bindings;
--> statement-breakpoint
INSERT INTO company_responsibility_resource_bindings (resource_id, organization_id, employee_id, employment_id, organization_unit_id, responsibility_type, responsibility_id, authority_scope_id, resource_revision, recorded_at) SELECT resource_id, organization_id, employee_id, employment_id, organization_unit_id, responsibility_type, responsibility_id, authority_scope_id, resource_revision, recorded_at FROM _stage_company_responsibility_resource_bindings;
--> statement-breakpoint
INSERT INTO company_personnel_reporting_bindings (resource_id, organization_id, resource_type, employee_id, employment_id, organization_unit_id, assignment_type, recorded_by_action_id, recorded_by_adoption_id) SELECT resource_id, organization_id, resource_type, employee_id, employment_id, organization_unit_id, assignment_type, recorded_by_action_id, recorded_by_adoption_id FROM _stage_company_personnel_reporting_bindings;
--> statement-breakpoint
DROP TABLE _stage_company_personnel_reporting_bindings;
--> statement-breakpoint
DROP TABLE _stage_company_responsibility_resource_bindings;
--> statement-breakpoint
DROP TABLE _stage_company_assignment_resource_bindings;
--> statement-breakpoint
DROP TABLE _stage_company_account_employee_resource_bindings;
--> statement-breakpoint
DROP TABLE _stage_company_organization_resource_bindings;
--> statement-breakpoint
DROP TABLE _stage_company_employee_lifecycle_revisions;
--> statement-breakpoint
DROP TABLE _stage_company_organization_units;
--> statement-breakpoint
DROP TABLE _stage_company_employment_attributes;
--> statement-breakpoint
DROP TABLE _stage_company_employments;
--> statement-breakpoint
DROP TABLE _stage_company_employees;
--> statement-breakpoint
CREATE UNIQUE INDEX company_employees_employee_code_uniq
  ON company_employees(employee_code);
--> statement-breakpoint
CREATE UNIQUE INDEX company_employments_employee_active_unique
  ON company_employments(employee_id)
  WHERE termination_date IS NULL AND status IN ('ACTIVE', 'ON_LEAVE');
--> statement-breakpoint
CREATE INDEX company_employments_employee_idx
  ON company_employments(employee_id);
--> statement-breakpoint
CREATE INDEX company_employments_status_idx
  ON company_employments(status);
--> statement-breakpoint
CREATE INDEX company_employment_attributes_employment_idx
  ON company_employment_attributes(employment_id);
--> statement-breakpoint
CREATE INDEX company_assignment_resource_bindings_employee_idx ON company_assignment_resource_bindings(employee_id);
--> statement-breakpoint
CREATE INDEX company_responsibility_resource_bindings_employee_idx ON company_responsibility_resource_bindings(employee_id);
--> statement-breakpoint
CREATE TRIGGER company_employees_identity_update
BEFORE UPDATE OF id, legacy_id ON company_employees
WHEN NEW.id IS NOT OLD.id OR NEW.legacy_id IS NOT OLD.legacy_id
BEGIN SELECT RAISE(ABORT, 'record_identity_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER company_employees_legacy_id_insert
BEFORE INSERT ON company_employees
WHEN NEW.legacy_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'record_legacy_id_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER company_employments_employee_immutable
BEFORE UPDATE OF employee_id ON company_employments
WHEN NEW.employee_id IS NOT OLD.employee_id
BEGIN
  SELECT RAISE(ABORT, 'employment employee identity is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_employments_identity_update
BEFORE UPDATE OF id, legacy_id ON company_employments
WHEN NEW.id IS NOT OLD.id OR NEW.legacy_id IS NOT OLD.legacy_id
BEGIN SELECT RAISE(ABORT, 'record_identity_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER company_employments_legacy_id_insert
BEFORE INSERT ON company_employments
WHEN NEW.legacy_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'record_legacy_id_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER company_employments_organization_period_guard
BEFORE UPDATE OF hire_date, termination_date ON company_employments
BEGIN
  SELECT RAISE(ABORT, 'employment change would orphan an organization assignment')
  WHERE EXISTS (
    SELECT 1 FROM company_organization_assignment_period_versions assignment
    WHERE assignment.employment_id = NEW.id
      AND assignment.is_void = 0
      AND assignment.revision = (
        SELECT max(latest.revision)
        FROM company_organization_assignment_period_versions latest
        WHERE latest.period_id = assignment.period_id
      )
      AND (
        NEW.hire_date > assignment.starts_on
        OR (
          NEW.termination_date IS NOT NULL
          AND (
            assignment.ends_on IS NULL
            OR assignment.ends_on > date(NEW.termination_date, '+1 day')
          )
        )
      )
  );

  SELECT RAISE(ABORT, 'employment change would orphan an organization responsibility')
  WHERE EXISTS (
    SELECT 1 FROM company_organization_responsibility_period_versions responsibility
    WHERE responsibility.employment_id = NEW.id
      AND responsibility.is_void = 0
      AND responsibility.revision = (
        SELECT max(latest.revision)
        FROM company_organization_responsibility_period_versions latest
        WHERE latest.period_id = responsibility.period_id
      )
      AND (
        NEW.hire_date > responsibility.starts_on
        OR (
          NEW.termination_date IS NOT NULL
          AND (
            responsibility.ends_on IS NULL
            OR responsibility.ends_on > date(NEW.termination_date, '+1 day')
          )
        )
      )
  );

  SELECT RAISE(ABORT, 'employment change would leave an assigned employee without manager')
  WHERE NEW.termination_date IS NOT NULL AND EXISTS (
    SELECT 1 FROM company_organization_assignment_period_versions assignment
    WHERE assignment.manager_employee_id = NEW.employee_id
      AND assignment.is_void = 0
      AND assignment.revision = (
        SELECT max(latest.revision)
        FROM company_organization_assignment_period_versions latest
        WHERE latest.period_id = assignment.period_id
      )
      AND (
        assignment.ends_on IS NULL
        OR assignment.ends_on > date(NEW.termination_date, '+1 day')
      )
  );
END;
--> statement-breakpoint
CREATE TRIGGER company_organization_units_identity_update
BEFORE UPDATE OF id, legacy_id ON company_organization_units
WHEN NEW.id IS NOT OLD.id OR NEW.legacy_id IS NOT OLD.legacy_id
BEGIN SELECT RAISE(ABORT, 'record_identity_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER company_organization_units_immutable_delete
BEFORE DELETE ON company_organization_units
BEGIN
  SELECT RAISE(ABORT, 'organization unit identity is append only');
END;
--> statement-breakpoint
CREATE TRIGGER company_organization_units_immutable_update
BEFORE UPDATE ON company_organization_units
BEGIN
  SELECT RAISE(ABORT, 'organization unit identity is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_organization_units_legacy_id_insert
BEFORE INSERT ON company_organization_units
WHEN NEW.legacy_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'record_legacy_id_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER company_organization_resource_binding_guard
AFTER INSERT ON company_organization_resource_bindings
WHEN 1
BEGIN
  SELECT RAISE(ABORT, 'organization resource history mismatch')
  WHERE EXISTS (SELECT 1 FROM company_organization_resource_mismatches WHERE organization_unit_id = NEW.organization_unit_id) OR NOT EXISTS (SELECT 1 FROM company_organization_unit_period_versions WHERE organization_unit_id = NEW.organization_unit_id);
END;
--> statement-breakpoint
CREATE TRIGGER company_organization_resource_bindings_no_delete
BEFORE DELETE ON company_organization_resource_bindings
BEGIN
  SELECT RAISE(ABORT, 'organization resource connection is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_organization_resource_bindings_no_update
BEFORE UPDATE ON company_organization_resource_bindings
BEGIN
  SELECT RAISE(ABORT, 'organization resource connection is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_account_employee_resource_bindings_delete_guard
BEFORE DELETE ON company_account_employee_resource_bindings
BEGIN
  SELECT RAISE(ABORT, 'company account link bindings are immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_account_employee_resource_bindings_update_guard
BEFORE UPDATE ON company_account_employee_resource_bindings
BEGIN
  SELECT RAISE(ABORT, 'company account link bindings are immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_assignment_resource_bindings_delete_guard
BEFORE DELETE ON company_assignment_resource_bindings
BEGIN
  SELECT RAISE(ABORT, 'organization assignment source identity is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_assignment_resource_bindings_update_guard
BEFORE UPDATE ON company_assignment_resource_bindings
WHEN NEW.resource_id != OLD.resource_id OR NEW.organization_id != OLD.organization_id
  OR NEW.employee_id != OLD.employee_id OR NEW.resource_revision < OLD.resource_revision
BEGIN
  SELECT RAISE(ABORT, 'organization assignment source identity is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_responsibility_resource_binding_delete_guard
BEFORE DELETE ON company_responsibility_resource_bindings
BEGIN
  SELECT RAISE(ABORT, 'organization responsibility source identity is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_responsibility_resource_binding_update_guard
BEFORE UPDATE ON company_responsibility_resource_bindings
WHEN NEW.resource_id != OLD.resource_id OR NEW.organization_id != OLD.organization_id
  OR NEW.employee_id != OLD.employee_id OR NEW.employment_id != OLD.employment_id
  OR NEW.organization_unit_id != OLD.organization_unit_id OR NEW.responsibility_type != OLD.responsibility_type
  OR NEW.responsibility_id != OLD.responsibility_id OR NEW.authority_scope_id != OLD.authority_scope_id
  OR NEW.resource_revision < OLD.resource_revision
BEGIN
  SELECT RAISE(ABORT, 'organization responsibility source identity is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_personnel_reporting_binding_delete_guard
BEFORE DELETE ON company_personnel_reporting_bindings
BEGIN
  SELECT RAISE(ABORT, 'company personnel reporting binding is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_personnel_reporting_binding_insert_guard
BEFORE INSERT ON company_personnel_reporting_bindings
BEGIN
  SELECT RAISE(ABORT, 'company personnel reporting owner does not match')
  WHERE NOT EXISTS (
    SELECT 1 FROM company_resource_heads resource
    JOIN company_employments employment ON employment.id = NEW.employment_id
    WHERE resource.organization_id = NEW.organization_id AND resource.resource_type = 'reporting-relation'
      AND resource.resource_id = NEW.resource_id AND employment.employee_id = NEW.employee_id
      AND json_extract(resource.attributes_json, '$.employeeId') = NEW.employee_id
      AND json_extract(resource.attributes_json, '$.organizationUnitId') = NEW.organization_unit_id
  );
END;
--> statement-breakpoint
CREATE TRIGGER company_personnel_reporting_binding_update_guard
BEFORE UPDATE ON company_personnel_reporting_bindings
BEGIN
  SELECT RAISE(ABORT, 'company personnel reporting binding is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_personnel_reporting_coverage_insert_guard
AFTER INSERT ON company_personnel_reporting_bindings
BEGIN
  SELECT RAISE(ABORT, 'company personnel reporting assignment period is not covered')
  WHERE EXISTS (
    SELECT 1 FROM company_personnel_reporting_periods reporting
    WHERE NOT EXISTS (
      SELECT 1 FROM company_personnel_reporting_assignment_coverage assignment
      WHERE assignment.employee_id = reporting.employee_id AND assignment.employment_id = reporting.employment_id
        AND assignment.organization_unit_id = reporting.organization_unit_id
        AND assignment.assignment_type = reporting.assignment_type
        AND assignment.starts_on <= reporting.starts_on
        AND (assignment.ends_on IS NULL OR
          (reporting.ends_on IS NOT NULL AND reporting.ends_on <= assignment.ends_on))
    )
  );
END;
--> statement-breakpoint
-- 人物の外部アカウントを会社の台帳の記録に足す。有効な人物を指し、その人物は外部アカウントが残る間は取り消せない。
DROP TRIGGER company_workforce_resource_reference_guard;
--> statement-breakpoint
CREATE TRIGGER company_workforce_resource_reference_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.state = 'active' AND (
  (NEW.resource_type IN ('employee', 'person-external-account') AND NOT EXISTS (
    SELECT 1 FROM company_resource_heads AS person
    WHERE person.organization_id = NEW.organization_id
      AND person.resource_type = 'person'
      AND person.resource_id = json_extract(NEW.attributes_json, '$.personId')
      AND person.state = 'active'
  ))
  OR (NEW.resource_type IN (
    'employment', 'assignment', 'reporting-relation', 'office-assignment',
    'organizational-authority', 'account-employee-link'
  ) AND NOT EXISTS (
    SELECT 1 FROM company_resource_heads AS employee
    WHERE employee.organization_id = NEW.organization_id
      AND employee.resource_type = 'employee'
      AND employee.resource_id = json_extract(NEW.attributes_json, '$.employeeId')
      AND employee.state = 'active'
  ))
  OR (NEW.resource_type = 'reporting-relation' AND NOT EXISTS (
    SELECT 1 FROM company_resource_heads AS manager
    WHERE manager.organization_id = NEW.organization_id
      AND manager.resource_type = 'employee'
      AND manager.resource_id = json_extract(NEW.attributes_json, '$.managerEmployeeId')
      AND manager.state = 'active'
  ))
  OR (NEW.resource_type IN (
    'assignment', 'office-assignment', 'organizational-authority'
  ) AND NOT EXISTS (
    SELECT 1 FROM company_resource_heads AS employment
    WHERE employment.organization_id = NEW.organization_id
      AND employment.resource_type = 'employment'
      AND employment.resource_id = json_extract(NEW.attributes_json, '$.employmentId')
      AND json_extract(employment.attributes_json, '$.employeeId') =
          json_extract(NEW.attributes_json, '$.employeeId')
      AND employment.state = 'active'
  ))
)
BEGIN
  SELECT RAISE(ABORT, 'company_workforce_reference_not_found');
END;
--> statement-breakpoint
DROP TRIGGER company_workforce_resource_void_guard;
--> statement-breakpoint
CREATE TRIGGER company_workforce_resource_void_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.state = 'void'
  AND NEW.corrects_revision IS NULL
  AND NEW.resource_type IN ('person', 'employee', 'employment')
  AND EXISTS (
    SELECT 1 FROM company_resource_heads AS dependent
    WHERE dependent.organization_id = NEW.organization_id
      AND dependent.state = 'active'
      AND (
        (NEW.resource_type = 'person' AND dependent.resource_type IN ('employee', 'person-external-account')
         AND json_extract(dependent.attributes_json, '$.personId') = NEW.resource_id)
        OR (NEW.resource_type = 'employee' AND (
          (dependent.resource_type IN (
            'employment', 'assignment', 'reporting-relation', 'office-assignment',
            'collective-body-membership', 'organizational-authority', 'account-employee-link'
          ) AND json_extract(dependent.attributes_json, '$.employeeId') = NEW.resource_id)
          OR (dependent.resource_type = 'reporting-relation'
              AND json_extract(dependent.attributes_json, '$.managerEmployeeId') = NEW.resource_id)
          OR (dependent.resource_type = 'responsibility-assignment'
              AND json_extract(dependent.attributes_json, '$.holderType') = 'employee'
              AND json_extract(dependent.attributes_json, '$.holderId') = NEW.resource_id)
        ))
        OR (NEW.resource_type = 'employment' AND dependent.resource_type IN (
          'assignment', 'office-assignment', 'organizational-authority'
        ) AND json_extract(dependent.attributes_json, '$.employmentId') = NEW.resource_id)
      )
  )
BEGIN
  SELECT RAISE(ABORT, 'company_workforce_resource_is_in_use');
END;
--> statement-breakpoint
-- 提供元、場所、識別子の組は、有効なものの中で一つに限る。場所の無いものは空の文字として比べる。
CREATE UNIQUE INDEX company_active_person_external_account_uniq
  ON company_resource_heads(
    organization_id,
    json_extract(attributes_json, '$.provider'),
    ifnull(json_extract(attributes_json, '$.workspace'), ''),
    json_extract(attributes_json, '$.subject')
  )
  WHERE resource_type = 'person-external-account' AND state = 'active';
--> statement-breakpoint
-- system:admin が会社のほかの資格を兼ねなくなるため、用意してあるシステム管理者のロールに、足りない閲覧の権限を持たせる。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, 'employee:attributes:read' FROM system_iam_roles role
WHERE role.key = 'company:root';
