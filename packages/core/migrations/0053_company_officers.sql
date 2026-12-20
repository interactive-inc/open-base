-- Companyの資源に役員等の任期（officer）を加える。任期はCompanyの資源の版として company_resource_revisions に追記し、
-- 会社版、冪等キー、操作した主体、理由、証拠、訂正する版は他のCompanyの資源と同じ列で持つ。期間は就任の日を含み、
-- 退任の日の翌日を含まない半開区間とする。社外の旨は届け出た属性として持ち、要件を満たすかは判定しない。
CREATE TRIGGER company_officer_term_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'officer' AND (
  json_extract(NEW.attributes_json, '$.kind') NOT IN (
    'director', 'representative-director', 'auditor', 'accounting-advisor',
    'executive-officer', 'representative-executive-officer', 'accounting-auditor'
  )
  OR json_type(NEW.attributes_json, '$.outside') NOT IN ('true', 'false')
  OR (json_type(NEW.attributes_json, '$.outside') = 'true'
    AND json_extract(NEW.attributes_json, '$.kind') NOT IN ('director', 'auditor'))
  OR NOT (
    (json_extract(NEW.attributes_json, '$.holderType') = 'person'
      AND typeof(json_extract(NEW.attributes_json, '$.personId')) = 'text'
      AND json_type(NEW.attributes_json, '$.corporateName') = 'null'
      AND json_type(NEW.attributes_json, '$.corporateNumber') = 'null')
    OR (json_extract(NEW.attributes_json, '$.holderType') = 'corporation'
      AND json_extract(NEW.attributes_json, '$.kind') IN ('accounting-advisor', 'accounting-auditor')
      AND json_type(NEW.attributes_json, '$.personId') = 'null'
      AND json_type(NEW.attributes_json, '$.employeeId') = 'null'
      AND typeof(json_extract(NEW.attributes_json, '$.corporateName')) = 'text')
  )
  OR typeof(json_extract(NEW.attributes_json, '$.appointedOn')) IS NOT 'text'
  OR (json_type(NEW.attributes_json, '$.endedOn') = 'null') != (json_type(NEW.attributes_json, '$.endReason') = 'null')
  OR (json_type(NEW.attributes_json, '$.endReason') != 'null'
    AND json_extract(NEW.attributes_json, '$.endReason') NOT IN ('term-expired', 'resigned', 'dismissed', 'deceased', 'other'))
  OR (NEW.state = 'active' AND (
    json_extract(NEW.attributes_json, '$.appointedOn') > NEW.effective_from
    OR (json_type(NEW.attributes_json, '$.scheduledEndOn') != 'null'
      AND json_extract(NEW.attributes_json, '$.scheduledEndOn') < NEW.effective_from)
    OR NEW.effective_to IS NOT (
      CASE WHEN json_type(NEW.attributes_json, '$.endedOn') = 'null' THEN NULL
        ELSE date(json_extract(NEW.attributes_json, '$.endedOn'), '+1 day') END
    )
  ))
)
BEGIN
  SELECT RAISE(ABORT, 'company_officer_term_invalid');
END;
--> statement-breakpoint
-- 就任した人はCompanyの人物を指す。従業員を兼ねるときは、同じ人物の従業員だけを指せる。
CREATE TRIGGER company_officer_reference_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'officer' AND NEW.state = 'active'
  AND json_extract(NEW.attributes_json, '$.holderType') = 'person'
  AND (
    NOT EXISTS (
      SELECT 1 FROM company_resource_heads AS person
      WHERE person.organization_id = NEW.organization_id
        AND person.resource_type = 'person'
        AND person.resource_id = json_extract(NEW.attributes_json, '$.personId')
        AND person.state = 'active'
    )
    OR (json_type(NEW.attributes_json, '$.employeeId') != 'null' AND NOT EXISTS (
      SELECT 1 FROM company_resource_heads AS employee
      WHERE employee.organization_id = NEW.organization_id
        AND employee.resource_type = 'employee'
        AND employee.resource_id = json_extract(NEW.attributes_json, '$.employeeId')
        AND employee.state = 'active'
        AND json_extract(employee.attributes_json, '$.personId') = json_extract(NEW.attributes_json, '$.personId')
    ))
  )
BEGIN
  SELECT RAISE(ABORT, 'company_officer_reference_not_found');
END;
--> statement-breakpoint
-- 区分と就任した人は最初の版から変えない。退任を記録した任期は、訂正の版でなければ退任を消せない。
CREATE TRIGGER company_officer_identity_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'officer' AND NEW.revision > 1 AND EXISTS (
  SELECT 1 FROM company_resource_heads AS head
  WHERE head.organization_id = NEW.organization_id
    AND head.resource_type = 'officer'
    AND head.resource_id = NEW.resource_id
    AND (
      json_extract(head.attributes_json, '$.kind') IS NOT json_extract(NEW.attributes_json, '$.kind')
      OR json_extract(head.attributes_json, '$.holderType') IS NOT json_extract(NEW.attributes_json, '$.holderType')
      OR json_extract(head.attributes_json, '$.personId') IS NOT json_extract(NEW.attributes_json, '$.personId')
      OR (NEW.state = 'active' AND NEW.corrects_revision IS NULL
        AND json_type(head.attributes_json, '$.endedOn') != 'null'
        AND json_type(NEW.attributes_json, '$.endedOn') = 'null')
    )
)
BEGIN
  SELECT RAISE(ABORT, 'company_officer_identity_immutable');
END;
--> statement-breakpoint
-- 任期が指す人物と従業員は、任期を取り消すまで取り消せない。
CREATE TRIGGER company_officer_holder_in_use_guard
BEFORE INSERT ON company_resource_revisions
WHEN NEW.resource_type IN ('person', 'employee') AND NEW.state = 'void' AND EXISTS (
  SELECT 1 FROM company_resource_heads AS officer
  WHERE officer.organization_id = NEW.organization_id
    AND officer.resource_type = 'officer'
    AND officer.state = 'active'
    AND json_extract(officer.attributes_json,
      CASE NEW.resource_type WHEN 'person' THEN '$.personId' ELSE '$.employeeId' END) = NEW.resource_id
)
BEGIN
  SELECT RAISE(ABORT, 'company_officer_reference_in_use');
END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, 'officer:manage' FROM system_iam_roles role
WHERE role.key = 'company:root';
