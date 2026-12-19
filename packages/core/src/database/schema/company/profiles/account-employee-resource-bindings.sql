CREATE TABLE company_account_employee_resource_bindings (
  resource_id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL DEFAULT 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d' CHECK (organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d'),
  resource_type TEXT NOT NULL DEFAULT 'account-employee-link' CHECK (resource_type = 'account-employee-link'),
  account_id TEXT NOT NULL UNIQUE REFERENCES system_accounts(id) ON DELETE RESTRICT,
  employee_id TEXT NOT NULL UNIQUE REFERENCES company_employees(id) ON DELETE RESTRICT,
  recorded_at INTEGER NOT NULL CHECK (recorded_at >= 0),
  FOREIGN KEY (organization_id, resource_type, resource_id)
    REFERENCES company_resource_heads(organization_id, resource_type, resource_id) ON DELETE RESTRICT,
  CHECK (length(resource_id) = 36 AND resource_id NOT GLOB '*[^0-9a-f-]*' AND substr(resource_id, 9, 1) = '-' AND substr(resource_id, 14, 1) = '-' AND substr(resource_id, 19, 1) = '-' AND substr(resource_id, 24, 1) = '-' AND length(replace(resource_id, '-', '')) = 32 AND substr(resource_id, 15, 1) GLOB '[1-8]' AND substr(resource_id, 20, 1) GLOB '[89ab]')
);
CREATE TABLE _company_account_link_copy_check (ok INTEGER NOT NULL CHECK (ok = 1));
INSERT INTO _company_account_link_copy_check (ok)
SELECT NOT EXISTS (
  SELECT 1 FROM company_resource_revisions resource
  JOIN company_resource_heads head ON head.organization_id = resource.organization_id
    AND head.resource_type = resource.resource_type AND head.resource_id = resource.resource_id
  WHERE resource.resource_type = 'account-employee-link' AND (
    resource.organization_id != 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d'
    OR json_extract(resource.attributes_json, '$.accountId') IS NOT json_extract(head.attributes_json, '$.accountId')
    OR json_extract(resource.attributes_json, '$.employeeId') IS NOT json_extract(head.attributes_json, '$.employeeId')
    OR EXISTS (SELECT 1 FROM company_account_employee_links original WHERE
      (original.account_id = json_extract(resource.attributes_json, '$.accountId')
        AND original.employee_id IS NOT json_extract(resource.attributes_json, '$.employeeId'))
      OR (original.employee_id = json_extract(resource.attributes_json, '$.employeeId')
        AND original.account_id IS NOT json_extract(resource.attributes_json, '$.accountId')))
  )
);
INSERT INTO company_account_employee_links (account_id, employee_id)
SELECT json_extract(head.attributes_json, '$.accountId'), json_extract(head.attributes_json, '$.employeeId')
FROM company_resource_heads head WHERE head.resource_type = 'account-employee-link'
  AND NOT EXISTS (SELECT 1 FROM company_account_employee_links original
    WHERE original.account_id = json_extract(head.attributes_json, '$.accountId'));
INSERT INTO company_account_employee_resource_bindings
  (resource_id, organization_id, account_id, employee_id, recorded_at)
SELECT resource_id, organization_id, json_extract(attributes_json, '$.accountId'),
  json_extract(attributes_json, '$.employeeId'), updated_at
FROM company_resource_heads WHERE resource_type = 'account-employee-link';
DROP TABLE _company_account_link_copy_check;
CREATE VIEW company_account_employee_link_periods AS
WITH effective_versions AS (
  SELECT resource.*, (
    SELECT min(later.effective_from) FROM company_resource_revisions later
    WHERE later.organization_id = resource.organization_id AND later.resource_type = resource.resource_type
      AND later.resource_id = resource.resource_id AND later.effective_from > resource.effective_from
  ) AS next_from FROM company_resource_revisions resource
  WHERE resource.resource_type = 'account-employee-link' AND resource.revision = (
    SELECT max(latest.revision) FROM company_resource_revisions latest
    WHERE latest.organization_id = resource.organization_id AND latest.resource_type = resource.resource_type
      AND latest.resource_id = resource.resource_id AND latest.effective_from = resource.effective_from
  )
)
SELECT binding.account_id, binding.employee_id, resource.effective_from AS starts_on,
  CASE WHEN resource.next_from IS NULL OR (resource.effective_to IS NOT NULL AND resource.effective_to < resource.next_from)
    THEN resource.effective_to ELSE resource.next_from END AS ends_on,
  binding.resource_id, resource.revision, resource.organization_revision, 'public' AS source
FROM effective_versions resource
JOIN company_account_employee_resource_bindings binding
  ON binding.organization_id = resource.organization_id AND binding.resource_id = resource.resource_id
WHERE resource.state = 'active'
UNION ALL
SELECT original.account_id, original.employee_id, NULL, NULL, NULL, NULL, NULL, 'legacy'
FROM company_account_employee_links original
WHERE NOT EXISTS (SELECT 1 FROM company_account_employee_resource_bindings binding
  WHERE binding.account_id = original.account_id OR binding.employee_id = original.employee_id)
  AND NOT EXISTS (SELECT 1 FROM company_resource_heads resource WHERE resource.resource_type = 'account-employee-link'
    AND CAST(json_extract(resource.attributes_json, '$.accountId') AS TEXT) = original.account_id)
  AND NOT EXISTS (SELECT 1 FROM company_resource_heads resource WHERE resource.resource_type = 'account-employee-link'
    AND CAST(json_extract(resource.attributes_json, '$.employeeId') AS TEXT) = original.employee_id);
CREATE INDEX company_account_link_head_account_idx ON company_resource_heads
  (CAST(json_extract(attributes_json, '$.accountId') AS TEXT)) WHERE resource_type = 'account-employee-link';
CREATE INDEX company_account_link_head_employee_idx ON company_resource_heads
  (CAST(json_extract(attributes_json, '$.employeeId') AS TEXT)) WHERE resource_type = 'account-employee-link';
DROP TRIGGER IF EXISTS company_account_employee_resource_bindings_update_guard;
CREATE TRIGGER company_account_employee_resource_bindings_update_guard
BEFORE UPDATE ON company_account_employee_resource_bindings
BEGIN
  SELECT RAISE(ABORT, 'company account link bindings are immutable');
END;
DROP TRIGGER IF EXISTS company_account_employee_resource_bindings_delete_guard;
CREATE TRIGGER company_account_employee_resource_bindings_delete_guard
BEFORE DELETE ON company_account_employee_resource_bindings
BEGIN
  SELECT RAISE(ABORT, 'company account link bindings are immutable');
END;
DROP TRIGGER IF EXISTS company_account_employee_resource_owner_guard;
CREATE TRIGGER company_account_employee_resource_owner_guard
BEFORE INSERT ON company_resource_revisions WHEN NEW.resource_type = 'account-employee-link'
BEGIN
  SELECT RAISE(ABORT, 'company account link owner is immutable') WHERE
    NEW.organization_id != 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d'
    OR EXISTS (SELECT 1 FROM company_resource_heads previous
      WHERE previous.organization_id = NEW.organization_id AND previous.resource_type = NEW.resource_type
        AND (previous.resource_id = NEW.resource_id AND (
          json_extract(previous.attributes_json, '$.accountId') IS NOT json_extract(NEW.attributes_json, '$.accountId')
          OR json_extract(previous.attributes_json, '$.employeeId') IS NOT json_extract(NEW.attributes_json, '$.employeeId'))
        OR previous.resource_id != NEW.resource_id AND (
          json_extract(previous.attributes_json, '$.accountId') = json_extract(NEW.attributes_json, '$.accountId')
          OR json_extract(previous.attributes_json, '$.employeeId') = json_extract(NEW.attributes_json, '$.employeeId'))))
    OR EXISTS (SELECT 1 FROM company_account_employee_links original WHERE
      original.account_id = json_extract(NEW.attributes_json, '$.accountId') AND original.employee_id IS NOT json_extract(NEW.attributes_json, '$.employeeId')
      OR original.employee_id = json_extract(NEW.attributes_json, '$.employeeId') AND original.account_id IS NOT json_extract(NEW.attributes_json, '$.accountId'));
  SELECT RAISE(ABORT, 'company account link account is missing') WHERE NOT EXISTS (
    SELECT 1 FROM system_accounts WHERE id = json_extract(NEW.attributes_json, '$.accountId')
  );
END;
DROP TRIGGER IF EXISTS company_account_employee_resource_commit_guard;
CREATE TRIGGER company_account_employee_resource_commit_guard
AFTER UPDATE OF revision ON company_organizations
BEGIN
  SELECT RAISE(ABORT, 'company account link employee is not connected') WHERE EXISTS (
    SELECT 1 FROM company_resource_heads resource
    WHERE resource.organization_id = NEW.id AND resource.resource_type = 'account-employee-link'
      AND NOT EXISTS (SELECT 1 FROM company_workforce_resource_bindings employee
        WHERE employee.organization_id = resource.organization_id AND employee.resource_type = 'employee'
          AND employee.resource_id = json_extract(resource.attributes_json, '$.employeeId'))
  );
  INSERT INTO company_account_employee_links (account_id, employee_id)
  SELECT json_extract(resource.attributes_json, '$.accountId'), json_extract(resource.attributes_json, '$.employeeId')
  FROM company_resource_heads resource WHERE resource.organization_id = NEW.id
    AND resource.resource_type = 'account-employee-link'
    AND NOT EXISTS (SELECT 1 FROM company_account_employee_links original
      WHERE original.account_id = json_extract(resource.attributes_json, '$.accountId'));
  INSERT INTO company_account_employee_resource_bindings
    (resource_id, organization_id, account_id, employee_id, recorded_at)
  SELECT resource_id, organization_id, json_extract(attributes_json, '$.accountId'),
    json_extract(attributes_json, '$.employeeId'), updated_at
  FROM company_resource_heads resource WHERE resource.organization_id = NEW.id
    AND resource.resource_type = 'account-employee-link'
    AND NOT EXISTS (SELECT 1 FROM company_account_employee_resource_bindings binding WHERE binding.resource_id = resource.resource_id);
  SELECT RAISE(ABORT, 'company account link period is not covered') WHERE EXISTS (
    SELECT 1 FROM company_account_employee_link_period_violations
  );
END;
CREATE VIEW company_account_employee_link_period_violations AS
WITH effective_versions AS (
  SELECT resource.* FROM company_resource_revisions resource
  WHERE resource.resource_type = 'employee' AND resource.revision = (
    SELECT max(latest.revision) FROM company_resource_revisions latest
    WHERE latest.organization_id = resource.organization_id AND latest.resource_type = resource.resource_type
      AND latest.resource_id = resource.resource_id AND latest.effective_from = resource.effective_from
  )
), next_versions AS (
  SELECT *, lead(effective_from) OVER (PARTITION BY organization_id, resource_id ORDER BY effective_from) AS next_from
  FROM effective_versions
), periods AS (
  SELECT organization_id, resource_id AS employee_id, effective_from AS starts_on,
    CASE WHEN next_from IS NULL OR (effective_to IS NOT NULL AND effective_to < next_from)
      THEN effective_to ELSE next_from END AS ends_on
  FROM next_versions WHERE state = 'active'
), prior AS (
  SELECT *, max(coalesce(ends_on, '9999-12-31')) OVER (
    PARTITION BY organization_id, employee_id ORDER BY starts_on, ends_on
    ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS covered_until
  FROM periods
), groups AS (
  SELECT *, sum(CASE WHEN covered_until IS NULL OR starts_on > covered_until THEN 1 ELSE 0 END) OVER (
    PARTITION BY organization_id, employee_id ORDER BY starts_on, ends_on ROWS UNBOUNDED PRECEDING) AS island
  FROM prior
), coverage AS (
  SELECT organization_id, employee_id, min(starts_on) AS starts_on,
    CASE WHEN max(ends_on IS NULL) = 1 THEN NULL ELSE max(ends_on) END AS ends_on
  FROM groups GROUP BY organization_id, employee_id, island
)
SELECT link.* FROM company_account_employee_link_periods link WHERE link.source = 'public'
  AND NOT EXISTS (SELECT 1 FROM coverage
    WHERE coverage.organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d' AND coverage.employee_id = link.employee_id
      AND coverage.starts_on <= link.starts_on
      AND (coverage.ends_on IS NULL OR (link.ends_on IS NOT NULL AND link.ends_on <= coverage.ends_on)));
CREATE TABLE _company_account_link_period_check (ok INTEGER NOT NULL CHECK (ok = 1));
INSERT INTO _company_account_link_period_check (ok)
SELECT NOT EXISTS (SELECT 1 FROM company_account_employee_link_period_violations)
  AND NOT EXISTS (SELECT 1 FROM company_account_employee_resource_bindings link
    WHERE NOT EXISTS (SELECT 1 FROM company_workforce_resource_bindings employee
      WHERE employee.organization_id = link.organization_id AND employee.resource_type = 'employee'
        AND employee.resource_id = link.employee_id));
DROP TABLE _company_account_link_period_check;

DROP VIEW IF EXISTS company_governance_organization_reference_violations;
DROP VIEW IF EXISTS company_governance_organization_unit_coverage;
CREATE VIEW company_governance_organization_unit_coverage AS
WITH periods AS (
  SELECT organization_id, json_extract(attributes_json, '$.organizationUnitId') AS organization_unit_id,
    effective_from AS starts_on, effective_to AS ends_on
  FROM company_resource_heads WHERE resource_type = 'organization-unit' AND state = 'active'
), prior AS (
  SELECT *, max(coalesce(ends_on, '9999-12-31')) OVER (
    PARTITION BY organization_id, organization_unit_id
    ORDER BY starts_on, ends_on ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
  ) AS covered_until FROM periods
), islands AS (
  SELECT *, sum(CASE WHEN covered_until IS NULL OR starts_on > covered_until THEN 1 ELSE 0 END) OVER (
    PARTITION BY organization_id, organization_unit_id ORDER BY starts_on, ends_on
    ROWS UNBOUNDED PRECEDING
  ) AS island FROM prior
)
SELECT organization_id, organization_unit_id, min(starts_on) AS starts_on,
  CASE WHEN max(ends_on IS NULL) = 1 THEN NULL ELSE max(ends_on) END AS ends_on
FROM islands GROUP BY organization_id, organization_unit_id, island;

CREATE VIEW company_governance_organization_reference_violations AS
SELECT resource.organization_id, resource.resource_type, resource.resource_id
FROM company_resource_heads resource
WHERE resource.state = 'active' AND (
  (resource.resource_type = 'organizational-office' AND (
    NOT EXISTS (
      SELECT 1 FROM company_governance_organization_unit_coverage unit
      WHERE unit.organization_id = resource.organization_id
        AND unit.organization_unit_id = json_extract(resource.attributes_json, '$.organizationUnitId')
        AND unit.starts_on <= resource.effective_from
        AND (unit.ends_on IS NULL OR (resource.effective_to IS NOT NULL AND resource.effective_to <= unit.ends_on))
    ) OR NOT EXISTS (
      SELECT 1 FROM company_resource_heads position
      WHERE position.organization_id = resource.organization_id AND position.resource_type = 'position'
        AND position.resource_id = json_extract(resource.attributes_json, '$.positionId')
        AND position.state = 'active' AND position.effective_from <= resource.effective_from
        AND (position.effective_to IS NULL OR (resource.effective_to IS NOT NULL AND resource.effective_to <= position.effective_to))
    )
  )) OR (resource.resource_type = 'authority-scope'
    AND json_extract(resource.attributes_json, '$.scopeType') = 'organization-unit'
    AND NOT EXISTS (
      SELECT 1 FROM company_governance_organization_unit_coverage unit
      WHERE unit.organization_id = resource.organization_id
        AND unit.organization_unit_id = json_extract(resource.attributes_json, '$.scopeId')
        AND unit.starts_on <= resource.effective_from
        AND (unit.ends_on IS NULL OR (resource.effective_to IS NOT NULL AND resource.effective_to <= unit.ends_on))
    )
  )
);

SELECT json_extract('{}', 'company_governance_organization_reference_invalid')
FROM company_governance_organization_reference_violations LIMIT 1;

DROP TRIGGER IF EXISTS company_organizational_office_reference_guard;
CREATE TRIGGER company_organizational_office_reference_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'organizational-office' AND NEW.state = 'active' AND (
  NOT EXISTS (
    SELECT 1 FROM company_governance_organization_unit_coverage unit
    WHERE unit.organization_id = NEW.organization_id
      AND unit.organization_unit_id = json_extract(NEW.attributes_json, '$.organizationUnitId')
      AND unit.starts_on <= NEW.effective_from
      AND (unit.ends_on IS NULL OR (NEW.effective_to IS NOT NULL AND NEW.effective_to <= unit.ends_on))
  ) OR NOT EXISTS (
    SELECT 1 FROM company_resource_heads position
    WHERE position.organization_id = NEW.organization_id AND position.resource_type = 'position'
      AND position.resource_id = json_extract(NEW.attributes_json, '$.positionId')
      AND position.state = 'active' AND position.effective_from <= NEW.effective_from
      AND (position.effective_to IS NULL OR (NEW.effective_to IS NOT NULL AND NEW.effective_to <= position.effective_to))
  )
)
BEGIN
  SELECT RAISE(ABORT, 'company_governance_organization_reference_invalid');
END;

DROP TRIGGER IF EXISTS company_authority_scope_reference_guard;
CREATE TRIGGER company_authority_scope_reference_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'authority-scope' AND NEW.state = 'active' AND (
  (json_extract(NEW.attributes_json, '$.scopeType') = 'organization-unit' AND NOT EXISTS (
    SELECT 1 FROM company_governance_organization_unit_coverage unit
    WHERE unit.organization_id = NEW.organization_id
      AND unit.organization_unit_id = json_extract(NEW.attributes_json, '$.scopeId')
      AND unit.starts_on <= NEW.effective_from
      AND (unit.ends_on IS NULL OR (NEW.effective_to IS NOT NULL AND NEW.effective_to <= unit.ends_on))
  )) OR (json_extract(NEW.attributes_json, '$.scopeType') IN ('legal-entity', 'site', 'workplace') AND NOT EXISTS (
    SELECT 1 FROM company_resource_heads scoped
    WHERE scoped.organization_id = NEW.organization_id
      AND scoped.resource_type = json_extract(NEW.attributes_json, '$.scopeType')
      AND scoped.resource_id = json_extract(NEW.attributes_json, '$.scopeId') AND scoped.state = 'active'
  ))
)
BEGIN
  SELECT RAISE(ABORT, 'company_governance_organization_reference_invalid');
END;

DROP TRIGGER IF EXISTS company_governance_organization_revision_guard;
CREATE TRIGGER company_governance_organization_revision_guard
BEFORE UPDATE OF revision ON company_organizations
WHEN EXISTS (
  SELECT 1 FROM company_governance_organization_reference_violations violation
  WHERE violation.organization_id = NEW.id
)
BEGIN
  SELECT RAISE(ABORT, 'company_governance_organization_reference_invalid');
END;

DROP VIEW IF EXISTS company_employment_authority_violations;
CREATE VIEW company_employment_authority_violations AS
WITH effective_versions AS (
  SELECT resource.* FROM company_resource_revisions resource
  WHERE resource.resource_type IN ('office-assignment', 'organizational-authority')
    AND resource.revision = (
      SELECT max(latest.revision) FROM company_resource_revisions latest
      WHERE latest.organization_id = resource.organization_id AND latest.resource_type = resource.resource_type
        AND latest.resource_id = resource.resource_id AND latest.effective_from = resource.effective_from
    )
), next_versions AS (
  SELECT *, lead(effective_from) OVER (
    PARTITION BY organization_id, resource_type, resource_id ORDER BY effective_from
  ) AS next_from FROM effective_versions
), appointments AS (
  SELECT organization_id, resource_type, resource_id,
    json_extract(attributes_json, '$.employeeId') AS employee_id,
    json_extract(attributes_json, '$.employmentId') AS employment_id,
    json_extract(attributes_json, '$.scopeType') AS scope_type,
    json_extract(attributes_json, '$.scopeId') AS scope_id,
    effective_from AS starts_on,
    CASE WHEN next_from IS NULL OR (effective_to IS NOT NULL AND effective_to < next_from)
      THEN effective_to ELSE next_from END AS ends_on
  FROM next_versions WHERE state = 'active'
), periods AS (
  SELECT binding.organization_id, period.employee_id, period.period_id AS employment_id,
    'employment' AS kind, NULL AS scope_id, period.starts_on, period.ends_on
  FROM company_employment_period_versions period
  JOIN company_workforce_resource_bindings binding
    ON binding.resource_type = 'employee' AND binding.resource_id = period.employee_id
  WHERE period.is_void = 0 AND period.revision = (SELECT max(latest.revision)
    FROM company_employment_period_versions latest WHERE latest.period_id = period.period_id)
  UNION ALL
  SELECT binding.organization_id, period.employee_id, period.employment_id,
    'assignment', period.organization_unit_id, period.starts_on, period.ends_on
  FROM company_organization_assignment_coverage period
  JOIN company_workforce_resource_bindings binding
    ON binding.resource_type = 'employee' AND binding.resource_id = period.employee_id
  UNION ALL
  SELECT binding.organization_id, period.employee_id, period.employment_id,
    'assignment', NULL, period.starts_on, period.ends_on
  FROM company_organization_assignment_coverage period
  JOIN company_workforce_resource_bindings binding
    ON binding.resource_type = 'employee' AND binding.resource_id = period.employee_id
), prior AS (
  SELECT *, max(coalesce(ends_on, '9999-12-31')) OVER (
    PARTITION BY organization_id, employee_id, employment_id, kind, scope_id
    ORDER BY starts_on, ends_on ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
  ) AS covered_until FROM periods
), islands AS (
  SELECT *, sum(CASE WHEN covered_until IS NULL OR starts_on > covered_until THEN 1 ELSE 0 END) OVER (
    PARTITION BY organization_id, employee_id, employment_id, kind, scope_id
    ORDER BY starts_on, ends_on ROWS UNBOUNDED PRECEDING
  ) AS island FROM prior
), coverage AS (
  SELECT organization_id, employee_id, employment_id, kind, scope_id, min(starts_on) AS starts_on,
    CASE WHEN max(ends_on IS NULL) = 1 THEN NULL ELSE max(ends_on) END AS ends_on
  FROM islands GROUP BY organization_id, employee_id, employment_id, kind, scope_id, island
)
SELECT appointment.* FROM appointments appointment WHERE
  NOT EXISTS (
    SELECT 1 FROM coverage WHERE coverage.organization_id = appointment.organization_id
      AND coverage.employee_id = appointment.employee_id AND coverage.employment_id = appointment.employment_id
      AND coverage.kind = 'employment' AND coverage.starts_on <= appointment.starts_on
      AND (coverage.ends_on IS NULL OR (appointment.ends_on IS NOT NULL AND appointment.ends_on <= coverage.ends_on))
  ) OR (appointment.resource_type = 'organizational-authority' AND NOT EXISTS (
    SELECT 1 FROM coverage WHERE coverage.organization_id = appointment.organization_id
      AND coverage.employee_id = appointment.employee_id AND coverage.employment_id = appointment.employment_id
      AND coverage.kind = 'assignment' AND coverage.starts_on <= appointment.starts_on
      AND (coverage.ends_on IS NULL OR (appointment.ends_on IS NOT NULL AND appointment.ends_on <= coverage.ends_on))
      AND ((appointment.scope_type = 'organization-unit' AND coverage.scope_id = appointment.scope_id)
        OR (appointment.scope_type = 'authority-scope' AND coverage.scope_id IS NULL))
  ));

SELECT json_extract('{}', 'company_employment_authority_period_not_covered')
FROM company_employment_authority_violations LIMIT 1;

DROP TRIGGER IF EXISTS company_employment_authority_commit_guard;
CREATE TRIGGER company_employment_authority_commit_guard
AFTER UPDATE OF revision ON company_organizations
WHEN NOT EXISTS (
  SELECT 1 FROM company_workforce_resource_bindings binding
  JOIN company_employee_lifecycle_revisions lifecycle ON lifecycle.employee_id = binding.employee_id
  WHERE binding.organization_id = NEW.id AND binding.resource_type = 'employee'
    AND binding.lifecycle_revision != lifecycle.revision
)
BEGIN
  SELECT RAISE(ABORT, 'company_employment_authority_period_not_covered')
  WHERE EXISTS (SELECT 1 FROM company_employment_authority_violations WHERE organization_id = NEW.id);
END;

DROP TRIGGER IF EXISTS company_employment_authority_projection_guard;
CREATE TRIGGER company_employment_authority_projection_guard
AFTER UPDATE OF lifecycle_revision ON company_workforce_resource_bindings
WHEN NEW.resource_type = 'employee' AND NEW.lifecycle_revision = (
  SELECT revision FROM company_employee_lifecycle_revisions WHERE employee_id = NEW.employee_id
) AND NOT EXISTS (
  SELECT 1 FROM company_resource_revisions resource
  JOIN company_organizations organization ON organization.id = resource.organization_id
  WHERE resource.organization_id = NEW.organization_id AND resource.organization_revision > organization.revision
)
BEGIN
  SELECT RAISE(ABORT, 'company_employment_authority_period_not_covered')
  WHERE EXISTS (SELECT 1 FROM company_employment_authority_violations
    WHERE organization_id = NEW.organization_id AND employee_id = NEW.employee_id);
END;

DROP TRIGGER IF EXISTS company_employment_authority_organization_guard;
CREATE TRIGGER company_employment_authority_organization_guard
AFTER UPDATE OF status ON company_organization_change_operations
WHEN NEW.status = 'COMPLETED' AND NOT EXISTS (
  SELECT 1 FROM company_resource_revisions resource
  JOIN company_organizations organization ON organization.id = resource.organization_id
  WHERE resource.organization_revision > organization.revision
)
BEGIN
  SELECT RAISE(ABORT, 'company_employment_authority_period_not_covered')
  WHERE EXISTS (SELECT 1 FROM company_employment_authority_violations);
END;

SELECT json_extract('{}', 'company_organization_resource_operation_incomplete')
FROM company_command_receipts receipt
JOIN company_organizations organization ON organization.id = receipt.organization_id
JOIN company_organization_change_operations operation
  ON operation.id = (SELECT key_operation.id FROM company_organization_change_operations key_operation WHERE key_operation.operation_key = 'org-resource:' || receipt.fingerprint)
WHERE receipt.organization_revision <= organization.revision AND operation.status != 'COMPLETED'
LIMIT 1;

DROP TRIGGER IF EXISTS company_employments_organization_period_guard;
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

DROP TRIGGER IF EXISTS company_organization_resource_operation_commit_guard;
CREATE TRIGGER company_organization_resource_operation_commit_guard
BEFORE UPDATE OF revision ON company_organizations
WHEN NEW.revision != OLD.revision
BEGIN
  SELECT RAISE(ABORT, 'organization change operation is incomplete')
  WHERE EXISTS (
    SELECT 1 FROM company_command_receipts receipt
    JOIN company_organization_change_operations operation
      ON operation.id = (SELECT key_operation.id FROM company_organization_change_operations key_operation WHERE key_operation.operation_key = 'org-resource:' || receipt.fingerprint)
    WHERE receipt.organization_id = NEW.id AND receipt.organization_revision = NEW.revision
      AND operation.status != 'COMPLETED'
  );
END;

WITH effective_versions AS (
  SELECT resource.* FROM company_resource_revisions resource
  WHERE resource.resource_type IN ('office-assignment', 'organizational-authority',
      'responsibility-assignment', 'collective-body-membership')
    AND resource.revision = (
      SELECT max(latest.revision) FROM company_resource_revisions latest
      WHERE latest.organization_id = resource.organization_id AND latest.resource_type = resource.resource_type
        AND latest.resource_id = resource.resource_id AND latest.effective_from = resource.effective_from
    )
), next_versions AS (
  SELECT *, lead(effective_from) OVER (
    PARTITION BY organization_id, resource_type, resource_id ORDER BY effective_from
  ) AS next_from FROM effective_versions
), appointments AS (
  SELECT organization_id, resource_type, resource_id,
    CASE WHEN resource_type = 'responsibility-assignment'
      THEN json_extract(attributes_json, '$.holderId')
      ELSE json_extract(attributes_json, '$.employeeId') END AS employee_id,
    json_extract(attributes_json, '$.employmentId') AS employment_id,
    json_extract(attributes_json, '$.scopeType') AS scope_type,
    json_extract(attributes_json, '$.scopeId') AS scope_id,
    effective_from AS starts_on,
    CASE WHEN next_from IS NULL OR (effective_to IS NOT NULL AND effective_to < next_from)
      THEN effective_to ELSE next_from END AS ends_on
  FROM next_versions WHERE state = 'active'
    AND (resource_type != 'responsibility-assignment' OR json_extract(attributes_json, '$.holderType') = 'employee')
), periods AS (
  SELECT binding.organization_id, period.employee_id, period.period_id AS employment_id,
    'employment' AS kind, NULL AS scope_id, period.starts_on, period.ends_on
  FROM company_employment_period_versions period
  JOIN company_workforce_resource_bindings binding
    ON binding.resource_type = 'employee' AND binding.resource_id = period.employee_id
  WHERE period.is_void = 0 AND period.revision = (SELECT max(latest.revision)
    FROM company_employment_period_versions latest WHERE latest.period_id = period.period_id)
  UNION ALL
  SELECT binding.organization_id, period.employee_id, NULL AS employment_id,
    'employment' AS kind, NULL AS scope_id, period.starts_on, period.ends_on
  FROM company_employment_period_versions period
  JOIN company_workforce_resource_bindings binding
    ON binding.resource_type = 'employee' AND binding.resource_id = period.employee_id
  WHERE period.is_void = 0 AND period.revision = (SELECT max(latest.revision)
    FROM company_employment_period_versions latest WHERE latest.period_id = period.period_id)
  UNION ALL
  SELECT binding.organization_id, period.employee_id, period.employment_id,
    'assignment', period.organization_unit_id, period.starts_on, period.ends_on
  FROM company_organization_assignment_coverage period
  JOIN company_workforce_resource_bindings binding
    ON binding.resource_type = 'employee' AND binding.resource_id = period.employee_id
  UNION ALL
  SELECT binding.organization_id, period.employee_id, period.employment_id,
    'assignment', NULL, period.starts_on, period.ends_on
  FROM company_organization_assignment_coverage period
  JOIN company_workforce_resource_bindings binding
    ON binding.resource_type = 'employee' AND binding.resource_id = period.employee_id
), prior AS (
  SELECT *, max(coalesce(ends_on, '9999-12-31')) OVER (
    PARTITION BY organization_id, employee_id, employment_id, kind, scope_id
    ORDER BY starts_on, ends_on ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
  ) AS covered_until FROM periods
), islands AS (
  SELECT *, sum(CASE WHEN covered_until IS NULL OR starts_on > covered_until THEN 1 ELSE 0 END) OVER (
    PARTITION BY organization_id, employee_id, employment_id, kind, scope_id
    ORDER BY starts_on, ends_on ROWS UNBOUNDED PRECEDING
  ) AS island FROM prior
), coverage AS (
  SELECT organization_id, employee_id, employment_id, kind, scope_id, min(starts_on) AS starts_on,
    CASE WHEN max(ends_on IS NULL) = 1 THEN NULL ELSE max(ends_on) END AS ends_on
  FROM islands GROUP BY organization_id, employee_id, employment_id, kind, scope_id, island
)
SELECT json_extract('{}', 'company_personal_governance_period_not_covered')
FROM appointments appointment WHERE
  NOT EXISTS (
    SELECT 1 FROM coverage WHERE coverage.organization_id = appointment.organization_id
      AND coverage.employee_id = appointment.employee_id AND coverage.employment_id IS appointment.employment_id
      AND coverage.kind = 'employment' AND coverage.starts_on <= appointment.starts_on
      AND (coverage.ends_on IS NULL OR (appointment.ends_on IS NOT NULL AND appointment.ends_on <= coverage.ends_on))
  ) OR (appointment.resource_type = 'organizational-authority' AND NOT EXISTS (
    SELECT 1 FROM coverage WHERE coverage.organization_id = appointment.organization_id
      AND coverage.employee_id = appointment.employee_id AND coverage.employment_id IS appointment.employment_id
      AND coverage.kind = 'assignment' AND coverage.starts_on <= appointment.starts_on
      AND (coverage.ends_on IS NULL OR (appointment.ends_on IS NOT NULL AND appointment.ends_on <= coverage.ends_on))
      AND ((appointment.scope_type = 'organization-unit' AND coverage.scope_id = appointment.scope_id)
        OR (appointment.scope_type = 'authority-scope' AND coverage.scope_id IS NULL))
  )) LIMIT 1;

DROP VIEW IF EXISTS company_employment_authority_violations;
CREATE VIEW company_employment_authority_violations AS
WITH effective_versions AS (
  SELECT resource.* FROM company_resource_revisions resource
  WHERE resource.resource_type IN ('office-assignment', 'organizational-authority',
      'responsibility-assignment', 'collective-body-membership')
    AND resource.revision = (
      SELECT max(latest.revision) FROM company_resource_revisions latest
      WHERE latest.organization_id = resource.organization_id AND latest.resource_type = resource.resource_type
        AND latest.resource_id = resource.resource_id AND latest.effective_from = resource.effective_from
    )
), next_versions AS (
  SELECT *, lead(effective_from) OVER (
    PARTITION BY organization_id, resource_type, resource_id ORDER BY effective_from
  ) AS next_from FROM effective_versions
), appointments AS (
  SELECT organization_id, resource_type, resource_id,
    CASE WHEN resource_type = 'responsibility-assignment'
      THEN json_extract(attributes_json, '$.holderId')
      ELSE json_extract(attributes_json, '$.employeeId') END AS employee_id,
    json_extract(attributes_json, '$.employmentId') AS employment_id,
    json_extract(attributes_json, '$.scopeType') AS scope_type,
    json_extract(attributes_json, '$.scopeId') AS scope_id,
    effective_from AS starts_on,
    CASE WHEN next_from IS NULL OR (effective_to IS NOT NULL AND effective_to < next_from)
      THEN effective_to ELSE next_from END AS ends_on
  FROM next_versions WHERE state = 'active'
    AND (resource_type != 'responsibility-assignment' OR json_extract(attributes_json, '$.holderType') = 'employee')
), periods AS (
  SELECT binding.organization_id, period.employee_id, period.period_id AS employment_id,
    'employment' AS kind, NULL AS scope_id, period.starts_on, period.ends_on
  FROM company_employment_period_versions period
  JOIN company_workforce_resource_bindings binding
    ON binding.resource_type = 'employee' AND binding.resource_id = period.employee_id
  WHERE period.is_void = 0 AND period.revision = (SELECT max(latest.revision)
    FROM company_employment_period_versions latest WHERE latest.period_id = period.period_id)
  UNION ALL
  SELECT binding.organization_id, period.employee_id, NULL AS employment_id,
    'employment' AS kind, NULL AS scope_id, period.starts_on, period.ends_on
  FROM company_employment_period_versions period
  JOIN company_workforce_resource_bindings binding
    ON binding.resource_type = 'employee' AND binding.resource_id = period.employee_id
  WHERE period.is_void = 0 AND period.revision = (SELECT max(latest.revision)
    FROM company_employment_period_versions latest WHERE latest.period_id = period.period_id)
  UNION ALL
  SELECT binding.organization_id, period.employee_id, period.employment_id,
    'assignment', period.organization_unit_id, period.starts_on, period.ends_on
  FROM company_organization_assignment_coverage period
  JOIN company_workforce_resource_bindings binding
    ON binding.resource_type = 'employee' AND binding.resource_id = period.employee_id
  UNION ALL
  SELECT binding.organization_id, period.employee_id, period.employment_id,
    'assignment', NULL, period.starts_on, period.ends_on
  FROM company_organization_assignment_coverage period
  JOIN company_workforce_resource_bindings binding
    ON binding.resource_type = 'employee' AND binding.resource_id = period.employee_id
), prior AS (
  SELECT *, max(coalesce(ends_on, '9999-12-31')) OVER (
    PARTITION BY organization_id, employee_id, employment_id, kind, scope_id
    ORDER BY starts_on, ends_on ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
  ) AS covered_until FROM periods
), islands AS (
  SELECT *, sum(CASE WHEN covered_until IS NULL OR starts_on > covered_until THEN 1 ELSE 0 END) OVER (
    PARTITION BY organization_id, employee_id, employment_id, kind, scope_id
    ORDER BY starts_on, ends_on ROWS UNBOUNDED PRECEDING
  ) AS island FROM prior
), coverage AS (
  SELECT organization_id, employee_id, employment_id, kind, scope_id, min(starts_on) AS starts_on,
    CASE WHEN max(ends_on IS NULL) = 1 THEN NULL ELSE max(ends_on) END AS ends_on
  FROM islands GROUP BY organization_id, employee_id, employment_id, kind, scope_id, island
)
SELECT appointment.* FROM appointments appointment WHERE
  NOT EXISTS (
    SELECT 1 FROM coverage WHERE coverage.organization_id = appointment.organization_id
      AND coverage.employee_id = appointment.employee_id AND coverage.employment_id IS appointment.employment_id
      AND coverage.kind = 'employment' AND coverage.starts_on <= appointment.starts_on
      AND (coverage.ends_on IS NULL OR (appointment.ends_on IS NOT NULL AND appointment.ends_on <= coverage.ends_on))
  ) OR (appointment.resource_type = 'organizational-authority' AND NOT EXISTS (
    SELECT 1 FROM coverage WHERE coverage.organization_id = appointment.organization_id
      AND coverage.employee_id = appointment.employee_id AND coverage.employment_id IS appointment.employment_id
      AND coverage.kind = 'assignment' AND coverage.starts_on <= appointment.starts_on
      AND (coverage.ends_on IS NULL OR (appointment.ends_on IS NOT NULL AND appointment.ends_on <= coverage.ends_on))
      AND ((appointment.scope_type = 'organization-unit' AND coverage.scope_id = appointment.scope_id)
        OR (appointment.scope_type = 'authority-scope' AND coverage.scope_id IS NULL))
  ));

