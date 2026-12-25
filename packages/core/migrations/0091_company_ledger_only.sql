-- 雇用、在籍、所属、責任、部署の期間を台帳だけで計算するので、期間の版の表と結び付けの表を消す。
-- 台帳に無い事実が1件でも残っていれば、CHECK に反して全体が止まる。
CREATE TABLE company_dropped_table_check (missing INTEGER NOT NULL CHECK (missing = 0));
--> statement-breakpoint
CREATE TABLE company_dropped_table_periods (
  source TEXT NOT NULL,
  fact TEXT NOT NULL,
  starts_on TEXT NOT NULL,
  ends_on TEXT NOT NULL
);
--> statement-breakpoint
-- 消す表の、最新で取り消していない期間。表を作った移行が置いた、誰も確かめていない最上位の組織は数えない。
INSERT INTO company_dropped_table_periods (source, fact, starts_on, ends_on)
SELECT 'table', json_array('unit', organization_unit_id, code, official_name, kind, parent_organization_unit_id),
  starts_on, coalesce(ends_on, '9999-12-31')
FROM company_organization_unit_period_versions AS period
WHERE is_void = 0
  AND NOT EXISTS (SELECT 1 FROM company_organization_unit_period_versions AS newer
    WHERE newer.period_id = period.period_id AND newer.revision > period.revision)
  AND NOT (kind = 'COMPANY' AND recorded_at = 0);
--> statement-breakpoint
INSERT INTO company_dropped_table_periods (source, fact, starts_on, ends_on)
SELECT 'table', json_array('employment', period_id, employee_id), starts_on, coalesce(ends_on, '9999-12-31')
FROM company_employment_period_versions AS period
WHERE is_void = 0
  AND NOT EXISTS (SELECT 1 FROM company_employment_period_versions AS newer
    WHERE newer.period_id = period.period_id AND newer.revision > period.revision)
UNION ALL
SELECT 'table', json_array('status', employment_period_id, employee_id, status), starts_on, coalesce(ends_on, '9999-12-31')
FROM company_employee_status_period_versions AS period
WHERE is_void = 0
  AND NOT EXISTS (SELECT 1 FROM company_employee_status_period_versions AS newer
    WHERE newer.period_id = period.period_id AND newer.revision > period.revision);
--> statement-breakpoint
INSERT INTO company_dropped_table_periods (source, fact, starts_on, ends_on)
SELECT 'table',
  json_array('assignment', employee_id, employment_id, organization_unit_id, assignment_type, position_title),
  starts_on, coalesce(ends_on, '9999-12-31')
FROM company_organization_assignment_period_versions AS period
WHERE is_void = 0
  AND NOT EXISTS (SELECT 1 FROM company_organization_assignment_period_versions AS newer
    WHERE newer.period_id = period.period_id AND newer.revision > period.revision)
UNION ALL
SELECT 'table', json_array('manager', employee_id, organization_unit_id, manager_employee_id),
  starts_on, coalesce(ends_on, '9999-12-31')
FROM company_organization_assignment_period_versions AS period
WHERE is_void = 0 AND manager_employee_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM company_organization_assignment_period_versions AS newer
    WHERE newer.period_id = period.period_id AND newer.revision > period.revision)
UNION ALL
SELECT 'table', json_array('responsibility', employee_id, organization_unit_id, responsibility_type),
  starts_on, coalesce(ends_on, '9999-12-31')
FROM company_organization_responsibility_period_versions AS period
WHERE is_void = 0
  AND NOT EXISTS (SELECT 1 FROM company_organization_responsibility_period_versions AS newer
    WHERE newer.period_id = period.period_id AND newer.revision > period.revision);
--> statement-breakpoint
-- 台帳の有効な期間を、同じ形にそろえる。
INSERT INTO company_dropped_table_periods (source, fact, starts_on, ends_on)
SELECT 'ledger', CASE resource_type
    WHEN 'organization-unit' THEN json_array('unit', attributes_json ->> '$.organizationUnitId',
      attributes_json ->> '$.code', attributes_json ->> '$.officialName', attributes_json ->> '$.kind',
      attributes_json ->> '$.parentOrganizationUnitId')
    WHEN 'assignment' THEN json_array('assignment', attributes_json ->> '$.employeeId',
      attributes_json ->> '$.employmentId', attributes_json ->> '$.organizationUnitId',
      attributes_json ->> '$.assignmentType', attributes_json ->> '$.positionTitle')
    ELSE json_array('manager', attributes_json ->> '$.employeeId', attributes_json ->> '$.organizationUnitId',
      attributes_json ->> '$.managerEmployeeId')
  END, starts_on, coalesce(ends_on, '9999-12-31')
FROM company_resource_effective_periods
WHERE organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d'
  AND resource_type IN ('organization-unit', 'assignment', 'reporting-relation');
--> statement-breakpoint
INSERT INTO company_dropped_table_periods (source, fact, starts_on, ends_on)
SELECT 'ledger', json_array('employment', resource_id, attributes_json ->> '$.employeeId'),
  starts_on, coalesce(ends_on, '9999-12-31')
FROM company_resource_effective_periods
WHERE organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d' AND resource_type = 'employment'
  AND attributes_json ->> '$.status' IN ('ACTIVE', 'ON_LEAVE')
UNION ALL
SELECT 'ledger', json_array('status', resource_id, attributes_json ->> '$.employeeId',
    CASE attributes_json ->> '$.status' WHEN 'ACTIVE' THEN 'active' ELSE 'leave' END),
  starts_on, coalesce(ends_on, '9999-12-31')
FROM company_resource_effective_periods
WHERE organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d' AND resource_type = 'employment'
  AND attributes_json ->> '$.status' IN ('ACTIVE', 'ON_LEAVE');
--> statement-breakpoint
INSERT INTO company_dropped_table_periods (source, fact, starts_on, ends_on)
SELECT 'ledger', json_array('responsibility', holder.attributes_json ->> '$.holderId',
    scope.attributes_json ->> '$.scopeId',
    CASE responsibility.attributes_json ->> '$.code'
      WHEN 'department_manager' THEN 'MANAGER' ELSE responsibility.attributes_json ->> '$.code' END),
  holder.starts_on, coalesce(holder.ends_on, '9999-12-31')
FROM company_resource_effective_periods AS holder
JOIN company_resource_heads AS scope ON scope.organization_id = holder.organization_id
  AND scope.resource_type = 'authority-scope'
  AND scope.resource_id = holder.attributes_json ->> '$.authorityScopeId'
JOIN company_resource_heads AS responsibility ON responsibility.organization_id = holder.organization_id
  AND responsibility.resource_type = 'responsibility'
  AND responsibility.resource_id = holder.attributes_json ->> '$.responsibilityId'
WHERE holder.organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d'
  AND holder.resource_type = 'responsibility-assignment';
--> statement-breakpoint
CREATE INDEX company_dropped_table_periods_fact_idx ON company_dropped_table_periods (source, fact);
--> statement-breakpoint
-- 消す表の期間のうち、同じ事実の台帳の期間を足しても日数が足りないもの。
INSERT INTO company_dropped_table_check (missing)
SELECT count(*) FROM company_dropped_table_periods AS kept
WHERE kept.source = 'table'
  AND julianday(kept.ends_on) - julianday(kept.starts_on) > (
    SELECT coalesce(sum(julianday(min(ledger.ends_on, kept.ends_on)) - julianday(max(ledger.starts_on, kept.starts_on))), 0)
    FROM company_dropped_table_periods AS ledger
    WHERE ledger.source = 'ledger' AND ledger.fact = kept.fact
      AND ledger.starts_on < kept.ends_on AND kept.starts_on < ledger.ends_on
  );
--> statement-breakpoint
-- 台帳に記録の無い従業員、台帳と区分が違う雇用、台帳に無い Account との対応、どこにも写していない雇用の属性。
INSERT INTO company_dropped_table_check (missing)
SELECT (SELECT count(*) FROM company_employees AS employee WHERE NOT EXISTS (
    SELECT 1 FROM company_resource_heads AS record
    WHERE record.resource_type = 'employee' AND record.resource_id = employee.id))
  + (SELECT count(*) FROM company_employments AS employment WHERE NOT EXISTS (
    SELECT 1 FROM company_resource_heads AS record
    WHERE record.resource_type = 'employment' AND record.resource_id = employment.id
      AND record.attributes_json ->> '$.employeeId' = employment.employee_id
      AND record.attributes_json ->> '$.employmentType' = employment.employment_type))
  + (SELECT count(*) FROM company_account_employee_links AS link WHERE NOT EXISTS (
    SELECT 1 FROM company_resource_revisions AS record
    WHERE record.resource_type = 'account-employee-link'
      AND record.attributes_json ->> '$.accountId' = link.account_id
      AND record.attributes_json ->> '$.employeeId' = link.employee_id))
  + (SELECT count(*) FROM company_employment_attributes);
--> statement-breakpoint
-- 発令が持ち主の上長の関係は、これからは最初の版を書いたコマンドで見分ける。
INSERT INTO company_dropped_table_check (missing)
SELECT count(*) FROM company_personnel_reporting_bindings AS binding
WHERE NOT EXISTS (
  SELECT 1 FROM company_resource_revisions AS record
  WHERE record.organization_id = binding.organization_id AND record.resource_type = 'reporting-relation'
    AND record.resource_id = binding.resource_id AND record.revision = 1
    AND (record.command_id LIKE 'lifecycle:%:0' OR record.command_id LIKE 'initial-workforce:%')
);
--> statement-breakpoint
-- 部署の操作のうち、理由と主体を残した台帳の版が無いもの。
INSERT INTO company_dropped_table_check (missing)
SELECT count(*) FROM company_organization_change_operations AS operation
WHERE operation.operation_key IS NULL AND operation.request_fingerprint GLOB '*[1-9a-f]*'
  AND NOT EXISTS (
    SELECT 1 FROM company_resource_revisions AS record WHERE record.command_id = 'legacy-org:' || operation.id
  );
--> statement-breakpoint
DROP TABLE company_dropped_table_check;
--> statement-breakpoint
DROP TABLE company_dropped_table_periods;
--> statement-breakpoint
DROP VIEW company_organization_assignment_coverage;
--> statement-breakpoint
DROP VIEW company_organization_unit_coverage;
--> statement-breakpoint
DROP TRIGGER company_personnel_reporting_owner_guard;
--> statement-breakpoint
DROP TABLE company_responsibility_period_bindings;
--> statement-breakpoint
DROP TABLE company_responsibility_resource_bindings;
--> statement-breakpoint
DROP TABLE company_assignment_period_bindings;
--> statement-breakpoint
DROP TABLE company_assignment_resource_bindings;
--> statement-breakpoint
DROP TABLE company_personnel_reporting_bindings;
--> statement-breakpoint
DROP TABLE company_assignment_resource_adoptions;
--> statement-breakpoint
DROP TABLE company_organization_resource_bindings;
--> statement-breakpoint
DROP TABLE company_account_employee_resource_bindings;
--> statement-breakpoint
DROP TABLE company_account_employee_links;
--> statement-breakpoint
-- コレクションの項目が指せるのは、台帳にいる従業員だけ。
DROP TRIGGER collection_employee_links_validate_insert;
--> statement-breakpoint
DROP TRIGGER collection_employee_links_validate_update;
--> statement-breakpoint
CREATE TRIGGER collection_employee_links_validate_insert BEFORE INSERT ON collection_employee_links
WHEN NOT EXISTS (
  SELECT 1 FROM collection_fields f WHERE f.organization_id=NEW.organization_id AND f.app_id=NEW.app_id
    AND f.collection_id=NEW.collection_id AND f.version=NEW.version AND f.field_id=NEW.field_id
    AND f.kind='employee'  AND NEW.ordinal BETWEEN 0 AND f.capacity-1
) OR NOT EXISTS (
  SELECT 1 FROM company_resource_heads
  WHERE organization_id=NEW.organization_id AND resource_type='employee' AND resource_id=NEW.employee_id
)
BEGIN
  SELECT RAISE(ABORT,'app_reference_invalid');
END;
--> statement-breakpoint
CREATE TRIGGER collection_employee_links_validate_update BEFORE UPDATE ON collection_employee_links
WHEN NOT EXISTS (
  SELECT 1 FROM collection_fields f WHERE f.organization_id=NEW.organization_id AND f.app_id=NEW.app_id
    AND f.collection_id=NEW.collection_id AND f.version=NEW.version AND f.field_id=NEW.field_id
    AND f.kind='employee'  AND NEW.ordinal BETWEEN 0 AND f.capacity-1
) OR NOT EXISTS (
  SELECT 1 FROM company_resource_heads
  WHERE organization_id=NEW.organization_id AND resource_type='employee' AND resource_id=NEW.employee_id
)
BEGIN
  SELECT RAISE(ABORT,'app_reference_invalid');
END;
--> statement-breakpoint
DROP TABLE company_workforce_resource_bindings;
--> statement-breakpoint
DROP TABLE company_employee_status_period_versions;
--> statement-breakpoint
DROP TABLE company_employment_period_versions;
--> statement-breakpoint
DROP TABLE company_organization_responsibility_period_versions;
--> statement-breakpoint
DROP TABLE company_organization_assignment_period_versions;
--> statement-breakpoint
DROP TABLE company_organization_unit_period_versions;
--> statement-breakpoint
DROP TABLE company_organization_units;
--> statement-breakpoint
DROP TABLE company_employment_attributes;
--> statement-breakpoint
DROP TABLE company_employments;
--> statement-breakpoint
-- 部署の操作は、送り直しを見分ける受付だけを残す。理由と主体は、同じ操作の台帳の版にある。
CREATE TABLE company_organization_change_receipts (
  id TEXT PRIMARY KEY NOT NULL,
  request_fingerprint TEXT NOT NULL
    CHECK (length(request_fingerprint) = 64 AND request_fingerprint NOT GLOB '*[^0-9a-f]*'),
  organization_unit_id TEXT NOT NULL CHECK (length(organization_unit_id) BETWEEN 1 AND 128),
  recorded_at INTEGER NOT NULL CHECK (recorded_at >= 0),
  CHECK (length(id) = 36 AND id NOT GLOB '*[^0-9a-f-]*' AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND length(replace(id, '-', '')) = 32 AND substr(id, 15, 1) GLOB '[1-8]' AND substr(id, 20, 1) GLOB '[89ab]')
);
--> statement-breakpoint
INSERT INTO company_organization_change_receipts (id, request_fingerprint, organization_unit_id, recorded_at)
SELECT operation.id, operation.request_fingerprint, record.attributes_json ->> '$.organizationUnitId', operation.recorded_at
FROM company_organization_change_operations AS operation
JOIN company_resource_revisions AS record ON record.command_id = 'legacy-org:' || operation.id
  AND record.organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d' AND record.resource_type = 'organization-unit'
GROUP BY operation.id;
--> statement-breakpoint
DROP TABLE company_organization_change_operations;
--> statement-breakpoint
CREATE TRIGGER company_organization_change_receipts_immutable_update
BEFORE UPDATE ON company_organization_change_receipts
BEGIN
  SELECT RAISE(ABORT, 'organization change receipt immutable');
END;
--> statement-breakpoint
CREATE TRIGGER company_organization_change_receipts_immutable_delete
BEFORE DELETE ON company_organization_change_receipts
BEGIN
  SELECT RAISE(ABORT, 'organization change receipt immutable');
END;
--> statement-breakpoint
ALTER TABLE company_bootstrap_receipts DROP COLUMN source_json;
--> statement-breakpoint
CREATE INDEX company_resource_revisions_holder_lookup_idx
  ON company_resource_revisions (organization_id, json_extract(attributes_json, '$.holderId'))
  WHERE json_extract(attributes_json, '$.holderId') IS NOT NULL;
