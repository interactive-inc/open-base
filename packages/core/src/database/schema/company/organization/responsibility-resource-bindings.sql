CREATE TABLE company_responsibility_resource_bindings (
  resource_id TEXT PRIMARY KEY NOT NULL CHECK (length(resource_id) BETWEEN 1 AND 255),
  organization_id TEXT NOT NULL REFERENCES company_organizations(id) ON DELETE RESTRICT CHECK (organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d'),
  employee_id TEXT NOT NULL REFERENCES company_employees(id) ON DELETE RESTRICT,
  employment_id TEXT NOT NULL REFERENCES company_employments(id) ON DELETE RESTRICT,
  organization_unit_id TEXT NOT NULL REFERENCES company_organization_units(id) ON DELETE RESTRICT,
  responsibility_type TEXT NOT NULL CHECK (length(responsibility_type) BETWEEN 1 AND 100),
  responsibility_id TEXT NOT NULL,
  authority_scope_id TEXT NOT NULL,
  resource_revision INTEGER NOT NULL CHECK (resource_revision >= 1),
  recorded_at INTEGER NOT NULL CHECK (recorded_at >= 0),
  CHECK (length(resource_id) = 36 AND resource_id NOT GLOB '*[^0-9a-f-]*' AND substr(resource_id, 9, 1) = '-' AND substr(resource_id, 14, 1) = '-' AND substr(resource_id, 19, 1) = '-' AND substr(resource_id, 24, 1) = '-' AND length(replace(resource_id, '-', '')) = 32 AND substr(resource_id, 15, 1) GLOB '[1-8]' AND substr(resource_id, 20, 1) GLOB '[89ab]')
);
CREATE INDEX company_responsibility_resource_bindings_employee_idx ON company_responsibility_resource_bindings(employee_id);
CREATE TABLE company_responsibility_period_bindings (
  period_id TEXT PRIMARY KEY NOT NULL,
  resource_id TEXT NOT NULL REFERENCES company_responsibility_resource_bindings(resource_id) ON DELETE RESTRICT,
  period_revision INTEGER NOT NULL CHECK (period_revision >= 1),
  source_revision INTEGER NOT NULL CHECK (source_revision >= 1),
  FOREIGN KEY (period_id, period_revision) REFERENCES company_organization_responsibility_period_versions(period_id, revision) ON DELETE RESTRICT,
  CHECK (length(period_id) = 36 AND period_id NOT GLOB '*[^0-9a-f-]*' AND substr(period_id, 9, 1) = '-' AND substr(period_id, 14, 1) = '-' AND substr(period_id, 19, 1) = '-' AND substr(period_id, 24, 1) = '-' AND length(replace(period_id, '-', '')) = 32 AND substr(period_id, 15, 1) GLOB '[1-8]' AND substr(period_id, 20, 1) GLOB '[89ab]')
);
CREATE INDEX company_responsibility_period_bindings_resource_idx ON company_responsibility_period_bindings(resource_id);

DROP TRIGGER IF EXISTS company_responsibility_resource_binding_update_guard;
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
DROP TRIGGER IF EXISTS company_responsibility_resource_binding_delete_guard;
CREATE TRIGGER company_responsibility_resource_binding_delete_guard
BEFORE DELETE ON company_responsibility_resource_bindings
BEGIN
  SELECT RAISE(ABORT, 'organization responsibility source identity is immutable');
END;
DROP TRIGGER IF EXISTS company_responsibility_period_binding_update_guard;
CREATE TRIGGER company_responsibility_period_binding_update_guard
BEFORE UPDATE ON company_responsibility_period_bindings
WHEN NEW.period_id != OLD.period_id OR NEW.resource_id != OLD.resource_id OR NEW.period_revision < OLD.period_revision
BEGIN
  SELECT RAISE(ABORT, 'organization responsibility period source is immutable');
END;
DROP TRIGGER IF EXISTS company_responsibility_period_binding_delete_guard;
CREATE TRIGGER company_responsibility_period_binding_delete_guard
BEFORE DELETE ON company_responsibility_period_bindings
BEGIN
  SELECT RAISE(ABORT, 'organization responsibility period source is immutable');
END;

CREATE VIEW company_responsibility_source_mismatches AS
WITH effective_versions AS (
  SELECT resource.* FROM company_resource_revisions resource
  JOIN company_responsibility_resource_bindings binding
    ON binding.organization_id = resource.organization_id AND binding.resource_id = resource.resource_id
  WHERE resource.resource_type = 'responsibility-assignment' AND resource.revision = (
    SELECT max(latest.revision) FROM company_resource_revisions latest
    WHERE latest.organization_id = resource.organization_id AND latest.resource_type = resource.resource_type
      AND latest.resource_id = resource.resource_id AND latest.effective_from = resource.effective_from
  )
), next_versions AS (
  SELECT *, lead(effective_from) OVER (PARTITION BY organization_id, resource_id ORDER BY effective_from) AS next_from
  FROM effective_versions
), definition_versions AS (
  SELECT resource.* FROM company_resource_revisions resource
  WHERE resource.resource_type IN ('responsibility', 'authority-scope') AND resource.revision = (
    SELECT max(latest.revision) FROM company_resource_revisions latest
    WHERE latest.organization_id = resource.organization_id AND latest.resource_type = resource.resource_type
      AND latest.resource_id = resource.resource_id AND latest.effective_from = resource.effective_from
  )
), definition_intervals AS (
  SELECT *, lead(effective_from) OVER (PARTITION BY organization_id, resource_type, resource_id ORDER BY effective_from) AS next_from
  FROM definition_versions
), intervals AS (
  SELECT organization_id, resource_id, 'public' AS kind, effective_from AS starts_on,
    CASE WHEN next_from IS NULL OR (effective_to IS NOT NULL AND effective_to < next_from)
      THEN effective_to ELSE next_from END AS ends_on
  FROM next_versions WHERE state = 'active'
  UNION ALL
  SELECT source.organization_id, source.resource_id, 'period', period.starts_on, period.ends_on
  FROM company_responsibility_resource_bindings source
  JOIN company_responsibility_period_bindings binding ON binding.resource_id = source.resource_id
  JOIN company_organization_responsibility_period_versions period ON period.period_id = binding.period_id
  WHERE period.is_void = 0 AND period.revision = (
    SELECT max(latest.revision) FROM company_organization_responsibility_period_versions latest WHERE latest.period_id = period.period_id
  )
  UNION ALL
  SELECT source.organization_id, source.resource_id, definition.resource_type, definition.effective_from,
    CASE WHEN definition.next_from IS NULL OR (definition.effective_to IS NOT NULL AND definition.effective_to < definition.next_from)
      THEN definition.effective_to ELSE definition.next_from END
  FROM company_responsibility_resource_bindings source
  JOIN definition_intervals definition ON definition.organization_id = source.organization_id AND (
    (definition.resource_type = 'responsibility' AND definition.resource_id = source.responsibility_id
      AND json_extract(definition.attributes_json, '$.code') = source.responsibility_type)
    OR (definition.resource_type = 'authority-scope' AND definition.resource_id = source.authority_scope_id
      AND json_extract(definition.attributes_json, '$.scopeType') = 'organization-unit'
      AND json_extract(definition.attributes_json, '$.scopeId') = source.organization_unit_id)
  ) WHERE definition.state = 'active'
), prior AS (
  SELECT *, max(coalesce(ends_on, '9999-12-31')) OVER (
    PARTITION BY organization_id, resource_id, kind ORDER BY starts_on, ends_on
    ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
  ) AS covered_until FROM intervals
), islands AS (
  SELECT *, sum(CASE WHEN covered_until IS NULL OR starts_on > covered_until THEN 1 ELSE 0 END) OVER (
    PARTITION BY organization_id, resource_id, kind ORDER BY starts_on, ends_on ROWS UNBOUNDED PRECEDING
  ) AS island FROM prior
), coverage AS (
  SELECT organization_id, resource_id, kind, min(starts_on) AS starts_on,
    CASE WHEN max(ends_on IS NULL) = 1 THEN NULL ELSE max(ends_on) END AS ends_on
  FROM islands GROUP BY organization_id, resource_id, kind, island
)
SELECT source.organization_id, source.resource_id FROM company_responsibility_resource_bindings source
WHERE NOT EXISTS (
  SELECT 1 FROM company_resource_heads head WHERE head.organization_id = source.organization_id
    AND head.resource_type = 'responsibility-assignment' AND head.resource_id = source.resource_id
    AND head.revision = source.resource_revision
) OR NOT EXISTS (
  SELECT 1 FROM company_resource_heads definition WHERE definition.organization_id = source.organization_id
    AND definition.resource_type = 'responsibility' AND definition.resource_id = source.responsibility_id
    AND json_extract(definition.attributes_json, '$.code') = source.responsibility_type
) OR NOT EXISTS (
  SELECT 1 FROM company_resource_heads scope WHERE scope.organization_id = source.organization_id
    AND scope.resource_type = 'authority-scope' AND scope.resource_id = source.authority_scope_id
    AND json_extract(scope.attributes_json, '$.scopeType') = 'organization-unit'
    AND json_extract(scope.attributes_json, '$.scopeId') = source.organization_unit_id
) OR EXISTS (
  SELECT 1 FROM company_resource_revisions resource WHERE resource.organization_id = source.organization_id
    AND resource.resource_type = 'responsibility-assignment' AND resource.resource_id = source.resource_id
    AND (json_extract(resource.attributes_json, '$.holderType') IS NOT 'employee'
      OR json_extract(resource.attributes_json, '$.holderId') IS NOT source.employee_id
      OR json_extract(resource.attributes_json, '$.responsibilityId') IS NOT source.responsibility_id
      OR json_extract(resource.attributes_json, '$.authorityScopeId') IS NOT source.authority_scope_id)
) OR EXISTS (
  SELECT 1 FROM company_responsibility_period_bindings binding
  JOIN company_organization_responsibility_period_versions period ON period.period_id = binding.period_id
  WHERE binding.resource_id = source.resource_id AND period.revision = (
    SELECT max(latest.revision) FROM company_organization_responsibility_period_versions latest WHERE latest.period_id = period.period_id
  ) AND (period.revision != binding.period_revision OR period.employee_id != source.employee_id
    OR period.employment_id != source.employment_id OR period.organization_unit_id != source.organization_unit_id
    OR period.responsibility_type != source.responsibility_type
    OR NOT EXISTS (SELECT 1 FROM company_resource_revisions resource WHERE resource.organization_id = source.organization_id
      AND resource.resource_type = 'responsibility-assignment' AND resource.resource_id = source.resource_id
      AND resource.revision = binding.source_revision))
) OR EXISTS (
  SELECT 1 FROM coverage expected WHERE expected.organization_id = source.organization_id AND expected.resource_id = source.resource_id
    AND expected.kind IN ('public', 'period') AND NOT EXISTS (
      SELECT 1 FROM coverage actual WHERE actual.organization_id = expected.organization_id AND actual.resource_id = expected.resource_id
        AND actual.kind IN ('public', 'period') AND actual.kind != expected.kind AND actual.starts_on <= expected.starts_on
        AND (actual.ends_on IS NULL OR (expected.ends_on IS NOT NULL AND expected.ends_on <= actual.ends_on))
    )
) OR EXISTS (
  SELECT 1 FROM coverage expected WHERE expected.organization_id = source.organization_id AND expected.resource_id = source.resource_id
    AND expected.kind = 'public' AND (
      NOT EXISTS (SELECT 1 FROM coverage definition WHERE definition.organization_id = expected.organization_id
        AND definition.resource_id = expected.resource_id AND definition.kind = 'responsibility'
        AND definition.starts_on <= expected.starts_on
        AND (definition.ends_on IS NULL OR (expected.ends_on IS NOT NULL AND expected.ends_on <= definition.ends_on)))
      OR NOT EXISTS (SELECT 1 FROM coverage scope WHERE scope.organization_id = expected.organization_id
        AND scope.resource_id = expected.resource_id AND scope.kind = 'authority-scope'
        AND scope.starts_on <= expected.starts_on
        AND (scope.ends_on IS NULL OR (expected.ends_on IS NOT NULL AND expected.ends_on <= scope.ends_on)))
    )
);

DROP TRIGGER IF EXISTS company_responsibility_source_completion_guard;
CREATE TRIGGER company_responsibility_source_completion_guard
BEFORE UPDATE OF status ON company_organization_change_operations
WHEN NEW.status = 'COMPLETED'
BEGIN
  SELECT RAISE(ABORT, 'organization responsibility public source is stale')
  WHERE EXISTS (SELECT 1 FROM company_responsibility_source_mismatches);
END;
DROP TRIGGER IF EXISTS company_responsibility_source_revision_guard;
CREATE TRIGGER company_responsibility_source_revision_guard
BEFORE UPDATE OF revision ON company_organizations
WHEN NOT EXISTS (
  SELECT 1 FROM company_workforce_resource_bindings binding
  JOIN company_employee_lifecycle_revisions lifecycle ON lifecycle.employee_id = binding.employee_id
  WHERE binding.organization_id = NEW.id AND binding.resource_type = 'employee' AND binding.lifecycle_revision != lifecycle.revision
)
BEGIN
  SELECT RAISE(ABORT, 'organization responsibility public source is stale')
  WHERE EXISTS (SELECT 1 FROM company_responsibility_source_mismatches WHERE organization_id = NEW.id);
END;

DROP TRIGGER IF EXISTS company_responsibility_lifecycle_completion_guard;
CREATE TRIGGER company_responsibility_lifecycle_completion_guard
AFTER UPDATE OF lifecycle_revision ON company_workforce_resource_bindings
WHEN NEW.resource_type = 'employee' AND NEW.lifecycle_revision != OLD.lifecycle_revision
BEGIN
  SELECT RAISE(ABORT, 'organization responsibility public source is stale')
  WHERE EXISTS (
    SELECT 1 FROM company_responsibility_source_mismatches mismatch
    JOIN company_responsibility_resource_bindings source ON source.resource_id = mismatch.resource_id
    WHERE source.employee_id = NEW.employee_id AND source.organization_id = NEW.organization_id
  );
END;

CREATE VIEW company_responsibility_assignment_overlaps AS
WITH effective_versions AS (
  SELECT resource.* FROM company_resource_revisions resource
  WHERE resource.resource_type = 'responsibility-assignment' AND resource.revision = (
    SELECT max(latest.revision) FROM company_resource_revisions latest
    WHERE latest.organization_id = resource.organization_id AND latest.resource_type = resource.resource_type
      AND latest.resource_id = resource.resource_id AND latest.effective_from = resource.effective_from
  )
), next_versions AS (
  SELECT *, lead(effective_from) OVER (PARTITION BY organization_id, resource_id ORDER BY effective_from) AS next_from
  FROM effective_versions
), intervals AS (
  SELECT organization_id, resource_id, effective_from AS starts_on,
    CASE WHEN next_from IS NULL OR (effective_to IS NOT NULL AND effective_to < next_from)
      THEN effective_to ELSE next_from END AS ends_on,
    json_extract(attributes_json, '$.responsibilityId') AS responsibility_id,
    json_extract(attributes_json, '$.holderType') AS holder_type,
    json_extract(attributes_json, '$.holderId') AS holder_id,
    json_extract(attributes_json, '$.authorityScopeId') AS scope_id
  FROM next_versions WHERE state = 'active'
)
SELECT DISTINCT first.organization_id, first.holder_type, first.holder_id
FROM intervals first JOIN intervals second
  ON first.organization_id = second.organization_id AND first.resource_id < second.resource_id
  AND first.responsibility_id = second.responsibility_id AND first.holder_type = second.holder_type
  AND first.holder_id = second.holder_id AND first.scope_id IS second.scope_id
  AND (first.ends_on IS NULL OR second.starts_on < first.ends_on)
  AND (second.ends_on IS NULL OR first.starts_on < second.ends_on);

SELECT json_extract('{}', 'company_responsibility_assignment_overlap') FROM company_responsibility_assignment_overlaps LIMIT 1;
DROP INDEX company_active_responsibility_assignment_uniq;

DROP TRIGGER IF EXISTS company_responsibility_assignment_revision_guard;
CREATE TRIGGER company_responsibility_assignment_revision_guard
BEFORE UPDATE OF revision ON company_organizations
WHEN NOT EXISTS (
  SELECT 1 FROM company_workforce_resource_bindings binding
  JOIN company_employee_lifecycle_revisions lifecycle ON lifecycle.employee_id = binding.employee_id
  WHERE binding.organization_id = NEW.id AND binding.resource_type = 'employee' AND binding.lifecycle_revision != lifecycle.revision
)
BEGIN
  SELECT RAISE(ABORT, 'organization responsibility assignment periods overlap')
  WHERE EXISTS (SELECT 1 FROM company_responsibility_assignment_overlaps WHERE organization_id = NEW.id);
END;
DROP TRIGGER IF EXISTS company_responsibility_assignment_operation_guard;
CREATE TRIGGER company_responsibility_assignment_operation_guard
BEFORE UPDATE OF status ON company_organization_change_operations
WHEN NEW.status = 'COMPLETED'
BEGIN
  SELECT RAISE(ABORT, 'organization responsibility assignment periods overlap')
  WHERE EXISTS (SELECT 1 FROM company_responsibility_assignment_overlaps);
END;
DROP TRIGGER IF EXISTS company_responsibility_assignment_lifecycle_guard;
CREATE TRIGGER company_responsibility_assignment_lifecycle_guard
AFTER UPDATE OF lifecycle_revision ON company_workforce_resource_bindings
WHEN NEW.resource_type = 'employee' AND NEW.lifecycle_revision != OLD.lifecycle_revision
BEGIN
  SELECT RAISE(ABORT, 'organization responsibility assignment periods overlap')
  WHERE EXISTS (SELECT 1 FROM company_responsibility_assignment_overlaps
    WHERE organization_id = NEW.organization_id AND holder_type = 'employee' AND holder_id = NEW.employee_id);
END;

CREATE TABLE company_responsibility_resource_adoptions (
  -- 旧来の主キーで行を足す書込みが残るため、主キーは列の既定値でも採番する。
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  command_id TEXT NOT NULL UNIQUE CHECK (length(command_id) BETWEEN 1 AND 200),
  operation_id TEXT NOT NULL UNIQUE REFERENCES company_organization_change_operations(id) ON DELETE RESTRICT,
  employee_id TEXT NOT NULL REFERENCES company_employees(id) ON DELETE RESTRICT,
  fingerprint TEXT NOT NULL CHECK (length(fingerprint) = 64),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
  expected_revision INTEGER NOT NULL CHECK (expected_revision >= 0),
  organization_revision INTEGER NOT NULL CHECK (organization_revision > expected_revision AND organization_revision <= expected_revision + 10),
  observed_on TEXT NOT NULL CHECK (length(observed_on) = 10),
  adopted_periods INTEGER NOT NULL CHECK (adopted_periods BETWEEN 1 AND 1000),
  snapshot_digest TEXT NOT NULL CHECK (length(snapshot_digest) = 64),
  source_json TEXT NOT NULL CHECK (json_valid(source_json) AND length(CAST(source_json AS BLOB)) <= 750000),
  mappings_json TEXT NOT NULL CHECK (json_valid(mappings_json) AND json_type(mappings_json) = 'array' AND json_array_length(mappings_json) = adopted_periods AND length(CAST(mappings_json AS BLOB)) <= 750000),
  recorded_at INTEGER NOT NULL CHECK (recorded_at >= 0),
  UNIQUE (employee_id, snapshot_digest),
  CHECK (length(id) = 36 AND id NOT GLOB '*[^0-9a-f-]*' AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND length(replace(id, '-', '')) = 32 AND substr(id, 15, 1) GLOB '[1-8]' AND substr(id, 20, 1) GLOB '[89ab]')
);
CREATE TRIGGER company_responsibility_resource_adoptions_identity_update
BEFORE UPDATE OF id ON company_responsibility_resource_adoptions
WHEN NEW.id IS NOT OLD.id
BEGIN SELECT RAISE(ABORT, 'record_identity_immutable'); END;

DROP TRIGGER IF EXISTS company_responsibility_adoption_insert_guard;
CREATE TRIGGER company_responsibility_adoption_insert_guard
BEFORE INSERT ON company_responsibility_resource_adoptions
BEGIN
  SELECT RAISE(ABORT, 'responsibility adoption evidence is incomplete') WHERE NOT EXISTS (
    SELECT 1 FROM company_organization_change_operations operation
    WHERE operation.id = NEW.operation_id AND operation.status = 'PENDING'
      AND operation.change_count = NEW.adopted_periods AND operation.applied_count = NEW.adopted_periods
      AND operation.actor_account_id = NEW.actor_account_id AND operation.reason = NEW.reason
  ) OR NEW.organization_revision != (SELECT revision FROM company_organizations WHERE id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d')
  OR NEW.adopted_periods != (SELECT count(*) FROM company_organization_responsibility_period_versions period WHERE period.recorded_by_action_id = NEW.operation_id)
  OR EXISTS (
    SELECT 1 FROM company_organization_responsibility_period_versions period
    WHERE period.recorded_by_action_id = NEW.operation_id AND (
      period.employee_id != NEW.employee_id OR NOT EXISTS (
        SELECT 1 FROM company_responsibility_period_bindings binding
        JOIN company_responsibility_resource_bindings source ON source.resource_id = binding.resource_id
        JOIN json_each(NEW.mappings_json) mapping ON json_extract(mapping.value, '$.periodId') = period.period_id
        WHERE binding.period_id = period.period_id AND binding.period_revision = period.revision AND binding.source_revision = source.resource_revision
          AND source.resource_revision >= 1 AND source.employee_id = NEW.employee_id
          AND source.responsibility_id = json_extract(mapping.value, '$.responsibilityId')
          AND source.authority_scope_id = json_extract(mapping.value, '$.authorityScopeId')
          AND EXISTS (SELECT 1 FROM company_resource_revisions applied
            WHERE applied.organization_id = source.organization_id
              AND applied.resource_type = 'responsibility-assignment'
              AND applied.resource_id = source.resource_id AND applied.revision = source.resource_revision
              AND applied.organization_revision > NEW.expected_revision
              AND applied.organization_revision <= NEW.organization_revision
              AND applied.actor_account_id = NEW.actor_account_id AND applied.reason = NEW.reason)
          AND (
            (json_type(mapping.value, '$.existingResourceId') IS NULL AND source.resource_revision = 1)
            OR (json_extract(mapping.value, '$.existingResourceId') = source.resource_id
              AND source.resource_revision > 1
              AND source.resource_revision = 1 + (
                SELECT max(json_extract(confirmed.value, '$.revision'))
                FROM json_each(NEW.source_json, '$.publicResponsibilities') confirmed
                WHERE json_extract(confirmed.value, '$.resourceId') = source.resource_id
                  AND json_type(confirmed.value, '$.bindingEmployeeId') = 'null'
              ))
          )
      )
    )
  );
END;
DROP TRIGGER IF EXISTS company_responsibility_adoption_update_guard;
CREATE TRIGGER company_responsibility_adoption_update_guard
BEFORE UPDATE ON company_responsibility_resource_adoptions
BEGIN
  SELECT RAISE(ABORT, 'responsibility adoption evidence is immutable');
END;
DROP TRIGGER IF EXISTS company_responsibility_adoption_delete_guard;
CREATE TRIGGER company_responsibility_adoption_delete_guard
BEFORE DELETE ON company_responsibility_resource_adoptions
BEGIN
  SELECT RAISE(ABORT, 'responsibility adoption evidence is immutable');
END;
DROP TRIGGER IF EXISTS company_responsibility_adoption_completion_guard;
CREATE TRIGGER company_responsibility_adoption_completion_guard
BEFORE UPDATE OF status ON company_organization_change_operations
WHEN NEW.status = 'COMPLETED' AND NEW.operation_key GLOB 'responsibility-adoption:*'
BEGIN
  SELECT RAISE(ABORT, 'responsibility adoption evidence is missing')
  WHERE NOT EXISTS (SELECT 1 FROM company_responsibility_resource_adoptions adoption WHERE adoption.operation_id = NEW.id);
END;

CREATE VIEW company_governance_resource_periods AS
WITH effective_versions AS (
  SELECT resource.* FROM company_resource_revisions resource
  WHERE resource.resource_type IN (
    'job', 'position', 'organizational-office', 'office-assignment', 'responsibility',
    'authority-scope', 'responsibility-assignment', 'collective-body',
    'collective-body-membership', 'organizational-authority', 'legal-entity',
    'site', 'workplace', 'employee', 'employment', 'organization-unit'
  ) AND resource.revision = (
    SELECT max(latest.revision) FROM company_resource_revisions latest
    WHERE latest.organization_id = resource.organization_id AND latest.resource_type = resource.resource_type
      AND latest.resource_id = resource.resource_id
      AND (resource.resource_type = 'organization-unit' OR latest.effective_from = resource.effective_from)
  )
), next_versions AS (
  SELECT *, lead(effective_from) OVER (
    PARTITION BY organization_id, resource_type, resource_id ORDER BY effective_from
  ) AS next_from FROM effective_versions
)
SELECT organization_id, resource_type, resource_id, attributes_json,
  CASE WHEN resource_type = 'organization-unit' THEN json_extract(attributes_json, '$.organizationUnitId')
    ELSE resource_id END AS reference_id,
  effective_from AS starts_on,
  CASE WHEN next_from IS NULL OR (effective_to IS NOT NULL AND effective_to < next_from)
    THEN effective_to ELSE next_from END AS ends_on
FROM next_versions WHERE state = 'active';

CREATE VIEW company_governance_resource_coverage AS
WITH prior AS (
  SELECT *, max(coalesce(ends_on, '9999-12-31')) OVER (
    PARTITION BY organization_id, resource_type, reference_id
    ORDER BY starts_on, ends_on ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
  ) AS covered_until FROM company_governance_resource_periods
), islands AS (
  SELECT *, sum(CASE WHEN covered_until IS NULL OR starts_on > covered_until THEN 1 ELSE 0 END) OVER (
    PARTITION BY organization_id, resource_type, reference_id ORDER BY starts_on, ends_on
    ROWS UNBOUNDED PRECEDING
  ) AS island FROM prior
)
SELECT organization_id, resource_type, reference_id, min(starts_on) AS starts_on,
  CASE WHEN max(ends_on IS NULL) = 1 THEN NULL ELSE max(ends_on) END AS ends_on
FROM islands GROUP BY organization_id, resource_type, reference_id, island;

CREATE VIEW company_governance_resource_references AS
SELECT resource.organization_id, resource.resource_type, resource.resource_id,
  resource.starts_on, resource.ends_on,
  json_extract(reference.value, '$[0]') AS target_type,
  json_extract(reference.value, '$[1]') AS target_id
FROM company_governance_resource_periods resource,
json_each(CASE resource.resource_type
  WHEN 'position' THEN json_array(json_array('job', json_extract(attributes_json, '$.jobId')))
  WHEN 'organizational-office' THEN json_array(
    json_array('position', json_extract(attributes_json, '$.positionId')),
    json_array('organization-unit', json_extract(attributes_json, '$.organizationUnitId')))
  WHEN 'office-assignment' THEN json_array(
    json_array('organizational-office', json_extract(attributes_json, '$.organizationalOfficeId')),
    json_array('employee', json_extract(attributes_json, '$.employeeId')),
    json_array('employment', json_extract(attributes_json, '$.employmentId')))
  WHEN 'authority-scope' THEN CASE
    WHEN json_extract(attributes_json, '$.scopeType') IN ('organization-unit', 'legal-entity', 'site', 'workplace')
    THEN json_array(json_array(json_extract(attributes_json, '$.scopeType'), json_extract(attributes_json, '$.scopeId')))
    ELSE json_array() END
  WHEN 'responsibility-assignment' THEN json_array(
    json_array('responsibility', json_extract(attributes_json, '$.responsibilityId')),
    json_array(json_extract(attributes_json, '$.holderType'), json_extract(attributes_json, '$.holderId')),
    json_array('authority-scope', json_extract(attributes_json, '$.authorityScopeId')))
  WHEN 'collective-body-membership' THEN json_array(
    json_array('collective-body', json_extract(attributes_json, '$.collectiveBodyId')),
    json_array('employee', json_extract(attributes_json, '$.employeeId')))
  WHEN 'organizational-authority' THEN json_array(
    json_array(json_extract(attributes_json, '$.scopeType'), json_extract(attributes_json, '$.scopeId')),
    json_array('employee', json_extract(attributes_json, '$.employeeId')),
    json_array('employment', json_extract(attributes_json, '$.employmentId')))
  ELSE json_array() END) reference
WHERE json_extract(reference.value, '$[1]') IS NOT NULL;

CREATE VIEW company_governance_reference_period_violations AS
SELECT reference.* FROM company_governance_resource_references reference
WHERE NOT EXISTS (
  SELECT 1 FROM company_governance_resource_coverage target
  WHERE target.organization_id = reference.organization_id AND target.resource_type = reference.target_type
    AND target.reference_id = reference.target_id AND target.starts_on <= reference.starts_on
    AND (target.ends_on IS NULL OR (reference.ends_on IS NOT NULL AND reference.ends_on <= target.ends_on))
);

SELECT json_extract('{}', 'company_governance_reference_period_not_covered')
FROM company_governance_reference_period_violations LIMIT 1;

CREATE TRIGGER company_governance_reference_period_commit_guard
BEFORE UPDATE OF revision ON company_organizations
BEGIN
  SELECT RAISE(ABORT, 'company_governance_reference_period_not_covered')
  WHERE EXISTS (SELECT 1 FROM company_governance_reference_period_violations WHERE organization_id = NEW.id);
END;

DROP TRIGGER company_governance_definition_void_guard;

DROP VIEW company_governance_organization_reference_violations;
CREATE VIEW company_governance_organization_reference_violations AS
SELECT DISTINCT organization_id, resource_type, resource_id
FROM company_governance_reference_period_violations
WHERE resource_type = 'organizational-office'
  OR (resource_type = 'authority-scope' AND target_type = 'organization-unit');

DROP TRIGGER company_position_job_guard;
CREATE TRIGGER company_position_job_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'position'
  AND NEW.state = 'active'
  AND json_extract(NEW.attributes_json, '$.jobId') IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM company_resource_revisions AS job
    WHERE job.organization_id = NEW.organization_id
      AND job.resource_type = 'job'
      AND job.resource_id = json_extract(NEW.attributes_json, '$.jobId')
      AND job.state = 'active'
  )
BEGIN
  SELECT RAISE(ABORT, 'company_position_job_not_found');
END;

DROP TRIGGER company_office_assignment_reference_guard;
CREATE TRIGGER company_office_assignment_reference_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'office-assignment'
  AND NEW.state = 'active'
  AND (
    NOT EXISTS (
      SELECT 1 FROM company_resource_revisions AS employee
      WHERE employee.organization_id = NEW.organization_id
        AND employee.resource_type = 'employee'
        AND employee.resource_id = json_extract(NEW.attributes_json, '$.employeeId')
        AND employee.state = 'active'
    )
    OR NOT EXISTS (
      SELECT 1 FROM company_resource_revisions AS employment
      WHERE employment.organization_id = NEW.organization_id
        AND employment.resource_type = 'employment'
        AND employment.resource_id = json_extract(NEW.attributes_json, '$.employmentId')
        AND employment.state = 'active'
    )
    OR NOT EXISTS (
      SELECT 1 FROM company_resource_revisions AS office
      WHERE office.organization_id = NEW.organization_id
        AND office.resource_type = 'organizational-office'
        AND office.resource_id = json_extract(NEW.attributes_json, '$.organizationalOfficeId')
        AND office.state = 'active'
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'company_office_assignment_reference_not_found');
END;

DROP TRIGGER company_responsibility_assignment_reference_guard;
CREATE TRIGGER company_responsibility_assignment_reference_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'responsibility-assignment'
  AND NEW.state = 'active'
  AND (
    NOT EXISTS (
      SELECT 1 FROM company_resource_revisions AS responsibility
      WHERE responsibility.organization_id = NEW.organization_id
        AND responsibility.resource_type = 'responsibility'
        AND responsibility.resource_id = json_extract(NEW.attributes_json, '$.responsibilityId')
        AND responsibility.state = 'active'
    )
    OR (
      json_extract(NEW.attributes_json, '$.authorityScopeId') IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM company_resource_revisions AS scope
        WHERE scope.organization_id = NEW.organization_id
          AND scope.resource_type = 'authority-scope'
          AND scope.resource_id = json_extract(NEW.attributes_json, '$.authorityScopeId')
          AND scope.state = 'active'
      )
    )
    OR NOT EXISTS (
      SELECT 1 FROM company_resource_revisions AS holder
      WHERE holder.organization_id = NEW.organization_id
        AND holder.resource_type = json_extract(NEW.attributes_json, '$.holderType')
        AND holder.resource_id = json_extract(NEW.attributes_json, '$.holderId')
        AND holder.state = 'active'
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'company_responsibility_assignment_reference_not_found');
END;

DROP TRIGGER company_collective_body_membership_reference_guard;
CREATE TRIGGER company_collective_body_membership_reference_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'collective-body-membership'
  AND NEW.state = 'active'
  AND (
    NOT EXISTS (
      SELECT 1 FROM company_resource_revisions AS body
      WHERE body.organization_id = NEW.organization_id
        AND body.resource_type = 'collective-body'
        AND body.resource_id = json_extract(NEW.attributes_json, '$.collectiveBodyId')
        AND body.state = 'active'
    )
    OR NOT EXISTS (
      SELECT 1 FROM company_resource_revisions AS employee
      WHERE employee.organization_id = NEW.organization_id
        AND employee.resource_type = 'employee'
        AND employee.resource_id = json_extract(NEW.attributes_json, '$.employeeId')
        AND employee.state = 'active'
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'company_collective_body_membership_reference_not_found');
END;

DROP TRIGGER company_organizational_authority_scope_guard;
CREATE TRIGGER company_organizational_authority_scope_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'organizational-authority'
  AND NEW.state = 'active'
  AND json_extract(NEW.attributes_json, '$.scopeType') = 'authority-scope'
  AND NOT EXISTS (
    SELECT 1 FROM company_resource_revisions AS scope
    WHERE scope.organization_id = NEW.organization_id
      AND scope.resource_type = 'authority-scope'
      AND scope.resource_id = json_extract(NEW.attributes_json, '$.scopeId')
      AND scope.state = 'active'
  )
BEGIN
  SELECT RAISE(ABORT, 'company_organizational_authority_scope_not_found');
END;

DROP TRIGGER company_organizational_office_reference_guard;
CREATE TRIGGER company_organizational_office_reference_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'organizational-office'
  AND NEW.state = 'active'
  AND (
    NOT EXISTS (
      SELECT 1
      FROM company_resource_revisions AS unit
      WHERE unit.organization_id = NEW.organization_id
        AND unit.resource_type = 'organization-unit'
        AND json_extract(unit.attributes_json, '$.organizationUnitId') = json_extract(NEW.attributes_json, '$.organizationUnitId')
        AND unit.state = 'active'
    )
    OR NOT EXISTS (
      SELECT 1
      FROM company_resource_revisions AS position
      WHERE position.organization_id = NEW.organization_id
        AND position.resource_type = 'position'
        AND position.resource_id = json_extract(NEW.attributes_json, '$.positionId')
        AND position.state = 'active'
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'company_governance_organization_reference_invalid');
END;

DROP TRIGGER company_authority_scope_reference_guard;
CREATE TRIGGER company_authority_scope_reference_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'authority-scope'
  AND NEW.state = 'active'
  AND json_extract(NEW.attributes_json, '$.scopeType') IN (
    'organization-unit', 'legal-entity', 'site', 'workplace'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM company_resource_revisions AS scoped
    WHERE scoped.organization_id = NEW.organization_id
      AND scoped.resource_type = json_extract(NEW.attributes_json, '$.scopeType')
      AND (CASE WHEN scoped.resource_type = 'organization-unit' THEN json_extract(scoped.attributes_json, '$.organizationUnitId') ELSE scoped.resource_id END) = json_extract(NEW.attributes_json, '$.scopeId')
      AND scoped.state = 'active'
  )
BEGIN
  SELECT RAISE(ABORT, 'company_governance_organization_reference_invalid');
END;

CREATE VIEW company_place_reference_period_violations AS
WITH place_references AS (
  SELECT organization_id, resource_type, resource_id, starts_on, ends_on,
    'legal-entity' AS target_type, json_extract(attributes_json, '$.legalEntityId') AS target_id
  FROM company_governance_resource_periods WHERE resource_type = 'site'
  UNION ALL
  SELECT organization_id, resource_type, resource_id, starts_on, ends_on,
    'site', json_extract(attributes_json, '$.siteId')
  FROM company_governance_resource_periods WHERE resource_type = 'workplace'
  UNION ALL
  SELECT organization_id, resource_type, resource_id, starts_on, ends_on,
    'organization-unit', json_extract(attributes_json, '$.organizationUnitId')
  FROM company_governance_resource_periods
  WHERE resource_type = 'workplace' AND json_extract(attributes_json, '$.organizationUnitId') IS NOT NULL
)
SELECT reference.* FROM place_references reference
WHERE NOT EXISTS (
  SELECT 1 FROM company_governance_resource_coverage target
  WHERE target.organization_id = reference.organization_id AND target.resource_type = reference.target_type
    AND target.reference_id = reference.target_id AND target.starts_on <= reference.starts_on
    AND (target.ends_on IS NULL OR (reference.ends_on IS NOT NULL AND reference.ends_on <= target.ends_on))
);

SELECT json_extract('{}', 'company_place_reference_period_not_covered')
FROM company_place_reference_period_violations LIMIT 1;

CREATE TRIGGER company_place_reference_period_commit_guard
BEFORE UPDATE OF revision ON company_organizations
BEGIN
  SELECT RAISE(ABORT, 'company_place_reference_period_not_covered')
  WHERE EXISTS (SELECT 1 FROM company_place_reference_period_violations WHERE organization_id = NEW.id);
END;

DROP TRIGGER company_site_legal_entity_guard;
CREATE TRIGGER company_site_legal_entity_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'site' AND NEW.state = 'active'
  AND NOT EXISTS (
    SELECT 1 FROM company_resource_revisions legal_entity
    WHERE legal_entity.organization_id = NEW.organization_id AND legal_entity.resource_type = 'legal-entity'
      AND legal_entity.resource_id = json_extract(NEW.attributes_json, '$.legalEntityId')
      AND legal_entity.state = 'active'
  )
BEGIN
  SELECT RAISE(ABORT, 'company_site_legal_entity_not_found');
END;

DROP TRIGGER company_workplace_site_guard;
CREATE TRIGGER company_workplace_site_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'workplace' AND NEW.state = 'active'
  AND NOT EXISTS (
    SELECT 1 FROM company_resource_revisions site
    WHERE site.organization_id = NEW.organization_id AND site.resource_type = 'site'
      AND site.resource_id = json_extract(NEW.attributes_json, '$.siteId') AND site.state = 'active'
  )
BEGIN
  SELECT RAISE(ABORT, 'company_workplace_site_not_found');
END;

DROP TRIGGER company_site_void_guard;
DROP TRIGGER company_legal_entity_void_guard;
CREATE VIEW company_reporting_reference_period_violations AS
WITH effective_versions AS (
  SELECT resource.* FROM company_resource_revisions resource
  WHERE resource.resource_type = 'reporting-relation' AND resource.revision = (
    SELECT max(latest.revision) FROM company_resource_revisions latest
    WHERE latest.organization_id = resource.organization_id AND latest.resource_type = resource.resource_type
      AND latest.resource_id = resource.resource_id AND latest.effective_from = resource.effective_from
  )
), next_versions AS (
  SELECT *, lead(effective_from) OVER (
    PARTITION BY organization_id, resource_id ORDER BY effective_from
  ) AS next_from FROM effective_versions
), relations AS (
  SELECT organization_id, resource_id, attributes_json, effective_from AS starts_on,
    CASE WHEN next_from IS NULL OR (effective_to IS NOT NULL AND effective_to < next_from)
      THEN effective_to ELSE next_from END AS ends_on
  FROM next_versions WHERE state = 'active'
), reporting_references AS (
  SELECT relation.organization_id, relation.resource_id, relation.starts_on, relation.ends_on,
    json_extract(reference.value, '$[0]') AS target_type,
    json_extract(reference.value, '$[1]') AS target_id
  FROM relations relation, json_each(json_array(
    json_array('employee', json_extract(attributes_json, '$.employeeId')),
    json_array('employee', json_extract(attributes_json, '$.managerEmployeeId')),
    json_array('organization-unit', json_extract(attributes_json, '$.organizationUnitId'))
  )) reference
)
SELECT reference.* FROM reporting_references reference
WHERE NOT EXISTS (
  SELECT 1 FROM company_governance_resource_coverage target
  WHERE target.organization_id = reference.organization_id AND target.resource_type = reference.target_type
    AND target.reference_id = reference.target_id AND target.starts_on <= reference.starts_on
    AND (target.ends_on IS NULL OR (reference.ends_on IS NOT NULL AND reference.ends_on <= target.ends_on))
);

SELECT json_extract('{}', 'company_reporting_reference_period_not_covered')
FROM company_reporting_reference_period_violations LIMIT 1;

CREATE TRIGGER company_reporting_reference_period_commit_guard
BEFORE UPDATE OF revision ON company_organizations
WHEN NEW.revision != OLD.revision
BEGIN
  SELECT RAISE(ABORT, 'company_reporting_reference_period_not_covered')
  WHERE EXISTS (SELECT 1 FROM company_reporting_reference_period_violations WHERE organization_id = NEW.id);
END;

CREATE VIEW company_grade_assignment_periods AS
WITH versions AS (
  SELECT resource.* FROM company_resource_revisions resource
  WHERE resource.resource_type IN ('employee', 'employment', 'grade', 'grade-assignment')
    AND resource.revision = (
      SELECT max(latest.revision) FROM company_resource_revisions latest
      WHERE latest.organization_id = resource.organization_id
        AND latest.resource_type = resource.resource_type AND latest.resource_id = resource.resource_id
        AND latest.effective_from = resource.effective_from
    )
), boundaries AS (
  SELECT *, lead(effective_from) OVER (
    PARTITION BY organization_id, resource_type, resource_id ORDER BY effective_from
  ) AS next_from FROM versions
)
SELECT organization_id, resource_type, resource_id, attributes_json,
  effective_from AS starts_on,
  CASE WHEN next_from IS NULL OR (effective_to IS NOT NULL AND effective_to < next_from)
    THEN effective_to ELSE next_from END AS ends_on
FROM boundaries WHERE state = 'active'
  AND (resource_type != 'employment' OR json_extract(attributes_json, '$.status') != 'TERMINATED');

CREATE VIEW company_grade_assignment_coverage AS
WITH prior AS (
  SELECT *, max(coalesce(ends_on, '9999-12-31')) OVER (
    PARTITION BY organization_id, resource_type, resource_id, json_extract(attributes_json, '$.employeeId')
    ORDER BY starts_on, ends_on ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
  ) AS covered_until FROM company_grade_assignment_periods
), islands AS (
  SELECT *, sum(CASE WHEN covered_until IS NULL OR starts_on > covered_until THEN 1 ELSE 0 END) OVER (
    PARTITION BY organization_id, resource_type, resource_id, json_extract(attributes_json, '$.employeeId')
    ORDER BY starts_on, ends_on ROWS UNBOUNDED PRECEDING
  ) AS island FROM prior
)
SELECT organization_id, resource_type, resource_id,
  json_extract(attributes_json, '$.employeeId') AS employee_id, min(starts_on) AS starts_on,
  CASE WHEN max(ends_on IS NULL) = 1 THEN NULL ELSE max(ends_on) END AS ends_on
FROM islands GROUP BY organization_id, resource_type, resource_id, employee_id, island;

CREATE VIEW company_grade_assignment_violations AS
SELECT assignment.organization_id, assignment.resource_id
FROM company_grade_assignment_periods assignment
WHERE assignment.resource_type = 'grade-assignment' AND (
  NOT EXISTS (
    SELECT 1 FROM company_grade_assignment_coverage employee
    WHERE employee.organization_id = assignment.organization_id AND employee.resource_type = 'employee'
      AND employee.resource_id = json_extract(assignment.attributes_json, '$.employeeId')
      AND employee.starts_on <= assignment.starts_on
      AND (employee.ends_on IS NULL OR (assignment.ends_on IS NOT NULL AND assignment.ends_on <= employee.ends_on))
  ) OR NOT EXISTS (
    SELECT 1 FROM company_grade_assignment_coverage employment
    WHERE employment.organization_id = assignment.organization_id AND employment.resource_type = 'employment'
      AND employment.resource_id = json_extract(assignment.attributes_json, '$.employmentId')
      AND employment.employee_id = json_extract(assignment.attributes_json, '$.employeeId')
      AND employment.starts_on <= assignment.starts_on
      AND (employment.ends_on IS NULL OR (assignment.ends_on IS NOT NULL AND assignment.ends_on <= employment.ends_on))
  ) OR NOT EXISTS (
    SELECT 1 FROM company_grade_assignment_coverage grade
    WHERE grade.organization_id = assignment.organization_id AND grade.resource_type = 'grade'
      AND grade.resource_id = json_extract(assignment.attributes_json, '$.gradeId')
      AND grade.starts_on <= assignment.starts_on
      AND (grade.ends_on IS NULL OR (assignment.ends_on IS NOT NULL AND assignment.ends_on <= grade.ends_on))
  ) OR EXISTS (
    SELECT 1 FROM company_grade_assignment_periods other
    WHERE other.organization_id = assignment.organization_id AND other.resource_type = 'grade-assignment'
      AND other.resource_id != assignment.resource_id
      AND json_extract(other.attributes_json, '$.employmentId') = json_extract(assignment.attributes_json, '$.employmentId')
      AND (other.ends_on IS NULL OR assignment.starts_on < other.ends_on)
      AND (assignment.ends_on IS NULL OR other.starts_on < assignment.ends_on)
  )
);

SELECT json_extract('{}', 'company_grade_assignment_invalid')
FROM company_grade_assignment_violations LIMIT 1;

DROP TRIGGER IF EXISTS company_grade_assignment_owner_guard;
CREATE TRIGGER company_grade_assignment_owner_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'grade-assignment'
BEGIN
  SELECT RAISE(ABORT, 'company_grade_assignment_owner_changed') WHERE EXISTS (
    SELECT 1 FROM company_resource_revisions original
    WHERE original.organization_id = NEW.organization_id AND original.resource_type = NEW.resource_type
      AND original.resource_id = NEW.resource_id AND original.revision = 1
      AND (json_extract(original.attributes_json, '$.employeeId') IS NOT json_extract(NEW.attributes_json, '$.employeeId')
        OR json_extract(original.attributes_json, '$.employmentId') IS NOT json_extract(NEW.attributes_json, '$.employmentId'))
  );
END;

DROP TRIGGER IF EXISTS company_grade_assignment_commit_guard;
CREATE TRIGGER company_grade_assignment_commit_guard
BEFORE UPDATE OF revision ON company_organizations
WHEN NEW.revision != OLD.revision
BEGIN
  SELECT RAISE(ABORT, 'company_grade_assignment_invalid') WHERE EXISTS (
    SELECT 1 FROM company_grade_assignment_violations WHERE organization_id = NEW.id
  );
END;

DROP INDEX company_resource_revisions_org_revision_idx;
CREATE INDEX company_resource_revisions_org_revision_idx
  ON company_resource_revisions (organization_id, organization_revision, resource_type, resource_id);

