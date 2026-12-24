-- 会社の記録の有効な期間を、一つの view だけで組み立てる。同じ発効日では最も新しい版を採り、訂正された版と、
-- 訂正のための取消を外してから、残った版を次の発効日で閉じる。規則は domain の CompanyResourceEffectivePeriodsValue と
-- 同じにする。組織の単位は一つの識別子が一つの期間を表すので、最も新しい版だけを見る。
CREATE VIEW company_resource_effective_periods AS
WITH effective_versions AS (
  SELECT resource.*, lead(resource.effective_from) OVER (
    PARTITION BY resource.organization_id, resource.resource_type, resource.resource_id
    ORDER BY resource.effective_from
  ) AS next_from
  FROM company_resource_revisions resource
  WHERE NOT (resource.state = 'void' AND resource.corrects_revision IS NOT NULL)
    AND NOT EXISTS (
      SELECT 1 FROM company_resource_revisions latest
      WHERE latest.organization_id = resource.organization_id AND latest.resource_type = resource.resource_type
        AND latest.resource_id = resource.resource_id AND latest.revision > resource.revision
        AND (resource.resource_type = 'organization-unit' OR latest.effective_from = resource.effective_from)
    )
    AND NOT EXISTS (
      SELECT 1 FROM company_resource_revisions correction
      WHERE correction.organization_id = resource.organization_id AND correction.resource_type = resource.resource_type
        AND correction.resource_id = resource.resource_id AND correction.corrects_revision = resource.revision
    )
)
SELECT organization_id, resource_type, resource_id, revision, attributes_json, effective_from AS starts_on,
  CASE WHEN next_from IS NULL OR (effective_to IS NOT NULL AND effective_to < next_from)
    THEN effective_to ELSE next_from END AS ends_on
FROM effective_versions WHERE state = 'active';
--> statement-breakpoint
-- 参照先の期間の確認。
DROP VIEW company_governance_resource_periods;
--> statement-breakpoint
CREATE VIEW company_governance_resource_periods AS
SELECT organization_id, resource_type, resource_id, attributes_json,
  CASE WHEN resource_type = 'organization-unit' THEN json_extract(attributes_json, '$.organizationUnitId')
    ELSE resource_id END AS reference_id,
  starts_on, ends_on
FROM company_resource_effective_periods
WHERE resource_type IN (
  'job', 'position', 'organizational-office', 'office-assignment', 'responsibility',
  'authority-scope', 'responsibility-assignment', 'collective-body',
  'collective-body-membership', 'organizational-authority', 'legal-entity',
  'site', 'workplace', 'employee', 'employment', 'organization-unit'
);
--> statement-breakpoint
-- 等級の割り当ての確認。
DROP VIEW company_grade_assignment_periods;
--> statement-breakpoint
CREATE VIEW company_grade_assignment_periods AS
SELECT organization_id, resource_type, resource_id, attributes_json, starts_on, ends_on
FROM company_resource_effective_periods
WHERE resource_type IN ('employee', 'employment', 'grade', 'grade-assignment')
  AND (resource_type != 'employment' OR json_extract(attributes_json, '$.status') != 'TERMINATED');
--> statement-breakpoint
-- 人事発令が決めた上長関係の期間。
DROP VIEW company_personnel_reporting_periods;
--> statement-breakpoint
CREATE VIEW company_personnel_reporting_periods AS
SELECT period.organization_id, period.resource_id, binding.employee_id, binding.employment_id,
  binding.organization_unit_id, binding.assignment_type, period.starts_on, period.ends_on
FROM company_resource_effective_periods period
JOIN company_personnel_reporting_bindings binding
  ON binding.organization_id = period.organization_id AND binding.resource_id = period.resource_id
WHERE period.resource_type = 'reporting-relation';
--> statement-breakpoint
-- 上長関係と雇用の期間の確認。
DROP VIEW company_reporting_employment_violations;
--> statement-breakpoint
CREATE VIEW company_reporting_employment_violations AS
WITH relations AS (
  SELECT organization_id, resource_id, attributes_json, starts_on, ends_on
  FROM company_resource_effective_periods WHERE resource_type = 'reporting-relation'
), participants AS (
  SELECT organization_id, resource_id, starts_on, ends_on,
    json_extract(attributes_json, '$.employeeId') AS employee_id FROM relations
  UNION ALL
  SELECT organization_id, resource_id, starts_on, ends_on,
    json_extract(attributes_json, '$.managerEmployeeId') AS employee_id FROM relations
), heads AS (
  SELECT binding.organization_id, period.employee_id, period.starts_on, period.ends_on
  FROM company_employment_period_versions period
  JOIN company_workforce_resource_bindings binding
    ON binding.resource_type = 'employee' AND binding.resource_id = period.employee_id
  WHERE period.is_void = 0 AND period.revision = (SELECT max(latest.revision)
    FROM company_employment_period_versions latest WHERE latest.period_id = period.period_id)
), prior AS (
  SELECT *, max(coalesce(ends_on, '9999-12-31')) OVER (
    PARTITION BY organization_id, employee_id ORDER BY starts_on, ends_on
    ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS covered_until
  FROM heads
), groups AS (
  SELECT *, sum(CASE WHEN covered_until IS NULL OR starts_on > covered_until THEN 1 ELSE 0 END) OVER (
    PARTITION BY organization_id, employee_id ORDER BY starts_on, ends_on ROWS UNBOUNDED PRECEDING) AS island
  FROM prior
), coverage AS (
  SELECT organization_id, employee_id, min(starts_on) AS starts_on,
    CASE WHEN max(ends_on IS NULL) = 1 THEN NULL ELSE max(ends_on) END AS ends_on
  FROM groups GROUP BY organization_id, employee_id, island
)
SELECT participant.* FROM participants participant WHERE NOT EXISTS (
  SELECT 1 FROM coverage WHERE coverage.organization_id = participant.organization_id
    AND coverage.employee_id = participant.employee_id AND coverage.starts_on <= participant.starts_on
    AND (coverage.ends_on IS NULL OR
      (participant.ends_on IS NOT NULL AND participant.ends_on <= coverage.ends_on))
);
--> statement-breakpoint
-- 上長関係の参照先の期間の確認。
DROP VIEW company_reporting_reference_period_violations;
--> statement-breakpoint
CREATE VIEW company_reporting_reference_period_violations AS
WITH relations AS (
  SELECT organization_id, resource_id, attributes_json, starts_on, ends_on
  FROM company_resource_effective_periods WHERE resource_type = 'reporting-relation'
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
--> statement-breakpoint
-- 就任、決裁資格、責務、合議体の構成員と、雇用と配属の期間の確認。
DROP VIEW company_employment_authority_violations;
--> statement-breakpoint
CREATE VIEW company_employment_authority_violations AS
WITH appointments AS (
  SELECT organization_id, resource_type, resource_id,
    CASE WHEN resource_type = 'responsibility-assignment'
      THEN json_extract(attributes_json, '$.holderId')
      ELSE json_extract(attributes_json, '$.employeeId') END AS employee_id,
    json_extract(attributes_json, '$.employmentId') AS employment_id,
    json_extract(attributes_json, '$.scopeType') AS scope_type,
    json_extract(attributes_json, '$.scopeId') AS scope_id,
    starts_on, ends_on
  FROM company_resource_effective_periods
  WHERE resource_type IN ('office-assignment', 'organizational-authority',
      'responsibility-assignment', 'collective-body-membership')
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
--> statement-breakpoint
-- Account の対応と従業員の期間の確認。
DROP VIEW company_account_employee_link_period_violations;
--> statement-breakpoint
CREATE VIEW company_account_employee_link_period_violations AS
WITH periods AS (
  SELECT organization_id, resource_id AS employee_id, starts_on, ends_on
  FROM company_resource_effective_periods WHERE resource_type = 'employee'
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
--> statement-breakpoint
-- 同じ人が同じ責務を重ねて持たないことの確認。
DROP VIEW company_responsibility_assignment_overlaps;
--> statement-breakpoint
CREATE VIEW company_responsibility_assignment_overlaps AS
WITH intervals AS (
  SELECT organization_id, resource_id, starts_on, ends_on,
    json_extract(attributes_json, '$.responsibilityId') AS responsibility_id,
    json_extract(attributes_json, '$.holderType') AS holder_type,
    json_extract(attributes_json, '$.holderId') AS holder_id,
    json_extract(attributes_json, '$.authorityScopeId') AS scope_id
  FROM company_resource_effective_periods WHERE resource_type = 'responsibility-assignment'
)
SELECT DISTINCT first.organization_id, first.holder_type, first.holder_id
FROM intervals first JOIN intervals second
  ON first.organization_id = second.organization_id AND first.resource_id < second.resource_id
  AND first.responsibility_id = second.responsibility_id AND first.holder_type = second.holder_type
  AND first.holder_id = second.holder_id AND first.scope_id IS second.scope_id
  AND (first.ends_on IS NULL OR second.starts_on < first.ends_on)
  AND (second.ends_on IS NULL OR first.starts_on < second.ends_on);
--> statement-breakpoint
-- 公開した責務と、組織の責務の期間の一致の確認。
DROP VIEW company_responsibility_source_mismatches;
--> statement-breakpoint
CREATE VIEW company_responsibility_source_mismatches AS
WITH intervals AS (
  SELECT source.organization_id, source.resource_id, 'public' AS kind, public.starts_on, public.ends_on
  FROM company_responsibility_resource_bindings source
  JOIN company_resource_effective_periods public ON public.organization_id = source.organization_id
    AND public.resource_type = 'responsibility-assignment' AND public.resource_id = source.resource_id
  UNION ALL
  SELECT source.organization_id, source.resource_id, 'period', period.starts_on, period.ends_on
  FROM company_responsibility_resource_bindings source
  JOIN company_responsibility_period_bindings binding ON binding.resource_id = source.resource_id
  JOIN company_organization_responsibility_period_versions period ON period.period_id = binding.period_id
  WHERE period.is_void = 0 AND period.revision = (
    SELECT max(latest.revision) FROM company_organization_responsibility_period_versions latest WHERE latest.period_id = period.period_id
  )
  UNION ALL
  SELECT source.organization_id, source.resource_id, definition.resource_type, definition.starts_on, definition.ends_on
  FROM company_responsibility_resource_bindings source
  JOIN company_resource_effective_periods definition ON definition.organization_id = source.organization_id AND (
    (definition.resource_type = 'responsibility' AND definition.resource_id = source.responsibility_id
      AND json_extract(definition.attributes_json, '$.code') = source.responsibility_type)
    OR (definition.resource_type = 'authority-scope' AND definition.resource_id = source.authority_scope_id
      AND json_extract(definition.attributes_json, '$.scopeType') = 'organization-unit'
      AND json_extract(definition.attributes_json, '$.scopeId') = source.organization_unit_id)
  )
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
--> statement-breakpoint
-- 人、従業員、雇用の期間の確認。
DROP TRIGGER company_workforce_projection_guard;
--> statement-breakpoint
CREATE TRIGGER company_workforce_projection_guard
BEFORE UPDATE OF revision ON company_organizations
WHEN NEW.revision != OLD.revision
BEGIN
  SELECT RAISE(ABORT, 'company_workforce_period_conflict')
  WHERE EXISTS (
    WITH latest AS (
      SELECT period.* FROM company_employment_period_versions AS period
      JOIN company_workforce_resource_bindings AS binding
        ON binding.employee_id = period.employee_id AND binding.resource_type = 'employee'
        AND binding.organization_id = NEW.id
      WHERE period.is_void = 0 AND NOT EXISTS (
        SELECT 1 FROM company_employment_period_versions AS newer
        WHERE newer.period_id = period.period_id AND newer.revision > period.revision
      )
    )
    SELECT 1 FROM latest AS left_period JOIN latest AS right_period
      ON left_period.employee_id = right_period.employee_id
      AND left_period.period_id < right_period.period_id
    WHERE (left_period.ends_on IS NULL OR right_period.starts_on < left_period.ends_on)
      AND (right_period.ends_on IS NULL OR left_period.starts_on < right_period.ends_on)
  );

  SELECT RAISE(ABORT, 'company_workforce_reference_period_conflict')
  WHERE EXISTS (
    WITH slices AS (
      SELECT resource_type, resource_id, attributes_json, starts_on, ends_on
      FROM company_resource_effective_periods
      WHERE organization_id = NEW.id AND resource_type IN ('person', 'employee')
    ),
    reference_intervals AS (
      SELECT 'employee' AS reference_type, period.employee_id AS reference_id,
        period.starts_on, period.ends_on
      FROM company_employment_period_versions AS period
      JOIN company_workforce_resource_bindings AS binding ON binding.resource_type = 'employee'
        AND binding.employee_id = period.employee_id AND binding.organization_id = NEW.id
      WHERE period.is_void = 0 AND NOT EXISTS (
        SELECT 1 FROM company_employment_period_versions AS newer
        WHERE newer.period_id = period.period_id AND newer.revision > period.revision
      )
      UNION ALL
      SELECT 'person', json_extract(employee.attributes_json, '$.personId'),
        employee.starts_on, employee.ends_on
      FROM slices AS employee
      JOIN company_workforce_resource_bindings AS binding ON binding.resource_type = 'employee'
        AND binding.resource_id = employee.resource_id AND binding.organization_id = NEW.id
      WHERE employee.resource_type = 'employee'
    ),
    reference_boundaries AS (
      SELECT resource_type, resource_id, starts_on AS boundary_on FROM slices
      UNION SELECT resource_type, resource_id, ends_on FROM slices WHERE ends_on IS NOT NULL
    ),
    reference_points AS (
      SELECT reference_type, reference_id, starts_on AS effective_on FROM reference_intervals
      UNION
      SELECT reference.reference_type, reference.reference_id, boundary.boundary_on
      FROM reference_intervals AS reference JOIN reference_boundaries AS boundary
        ON boundary.resource_type = reference.reference_type AND boundary.resource_id = reference.reference_id
      WHERE reference.starts_on <= boundary.boundary_on
        AND (reference.ends_on IS NULL OR boundary.boundary_on < reference.ends_on)
    )
    SELECT 1 FROM reference_points AS reference
    WHERE NOT EXISTS (
      SELECT 1 FROM slices AS target
      WHERE target.resource_type = reference.reference_type AND target.resource_id = reference.reference_id
        AND target.starts_on <= reference.effective_on
        AND (target.ends_on IS NULL OR reference.effective_on < target.ends_on)
    )
  );
END;
--> statement-breakpoint
-- 使用中の記録の取消を断る確認。開始日の訂正も古い開始日を取消で閉じるので、訂正のための取消はここで断らず、
-- 直した後の期間が使用中の記録を覆うかを上の view と trigger で確かめる。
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
        (NEW.resource_type = 'person' AND dependent.resource_type = 'employee'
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
