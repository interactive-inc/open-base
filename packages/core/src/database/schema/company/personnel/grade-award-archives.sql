CREATE TABLE company_grade_award_archives (
  -- 旧来の主キーで行を足す書込みが残るため、主キーは列の既定値でも採番する。
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  organization_id TEXT NOT NULL REFERENCES company_organizations(id) CHECK (organization_id = 'ad4f6cb1-774b-43ae-950f-80e9bc67c66d'),
  command_id TEXT NOT NULL,
  employee_id TEXT NOT NULL REFERENCES company_employees(id),
  fingerprint TEXT NOT NULL CHECK (length(fingerprint) = 64),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id),
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 2000),
  observed_on TEXT NOT NULL CHECK (length(observed_on) = 10),
  observed_company_revision INTEGER NOT NULL CHECK (observed_company_revision >= 0),
  snapshot_digest TEXT NOT NULL CHECK (length(snapshot_digest) = 64),
  source_json TEXT NOT NULL CHECK (json_valid(source_json)),
  recorded_at INTEGER NOT NULL CHECK (recorded_at >= 0),
  UNIQUE (organization_id, command_id),
  UNIQUE (organization_id, employee_id),
  CHECK (json_extract(source_json, '$.employeeId') IS employee_id),
  CHECK (json_extract(source_json, '$.organizationRevision') IS observed_company_revision),
  CHECK (length(id) = 36 AND id NOT GLOB '*[^0-9a-f-]*' AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND length(replace(id, '-', '')) = 32 AND substr(id, 15, 1) GLOB '[1-8]' AND substr(id, 20, 1) GLOB '[89ab]')
);
CREATE TRIGGER company_grade_award_archives_identity_update
BEFORE UPDATE OF id ON company_grade_award_archives
WHEN NEW.id IS NOT OLD.id
BEGIN SELECT RAISE(ABORT, 'record_identity_immutable'); END;

DROP TRIGGER IF EXISTS company_grade_award_archive_no_update;
CREATE TRIGGER company_grade_award_archive_no_update
BEFORE UPDATE ON company_grade_award_archives
BEGIN
  SELECT RAISE(ABORT, 'company grade award archives are immutable');
END;

DROP TRIGGER IF EXISTS company_grade_award_archive_no_delete;
CREATE TRIGGER company_grade_award_archive_no_delete
BEFORE DELETE ON company_grade_award_archives
BEGIN
  SELECT RAISE(ABORT, 'company grade award archives are immutable');
END;

CREATE TABLE company_personnel_annotations (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id TEXT UNIQUE,
  employee_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  from_department_code TEXT,
  to_department_code TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  CHECK (length(id) = 36 AND id NOT GLOB '*[^0-9a-f-]*' AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND length(replace(id, '-', '')) = 32 AND substr(id, 15, 1) GLOB '[1-8]' AND substr(id, 20, 1) GLOB '[89ab]')
);
CREATE TRIGGER company_personnel_annotations_legacy_id_insert
BEFORE INSERT ON company_personnel_annotations
WHEN NEW.legacy_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'record_legacy_id_immutable'); END;
CREATE TRIGGER company_personnel_annotations_identity_update
BEFORE UPDATE OF id, legacy_id ON company_personnel_annotations
WHEN NEW.id IS NOT OLD.id OR NEW.legacy_id IS NOT OLD.legacy_id
BEGIN SELECT RAISE(ABORT, 'record_identity_immutable'); END;
CREATE INDEX idx_company_personnel_annotations_employee ON company_personnel_annotations(employee_id);
CREATE INDEX idx_company_personnel_annotations_kind ON company_personnel_annotations(kind);

DROP TRIGGER IF EXISTS company_personnel_annotations_no_update;
CREATE TRIGGER company_personnel_annotations_no_update
BEFORE UPDATE ON company_personnel_annotations
BEGIN
  SELECT RAISE(ABORT, 'company personnel annotations are immutable');
END;

DROP TRIGGER IF EXISTS company_personnel_annotations_no_delete;
CREATE TRIGGER company_personnel_annotations_no_delete
BEFORE DELETE ON company_personnel_annotations
BEGIN
  SELECT RAISE(ABORT, 'company personnel annotations are immutable');
END;

DROP TRIGGER IF EXISTS company_personnel_annotations_no_replace;
CREATE TRIGGER company_personnel_annotations_no_replace
BEFORE INSERT ON company_personnel_annotations
WHEN EXISTS (SELECT 1 FROM company_personnel_annotations WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'company personnel annotations are immutable');
END;

CREATE VIEW company_employment_employer_reference_violations AS
SELECT employment.organization_id, employment.resource_id, employment.starts_on, employment.ends_on,
  json_extract(employment.attributes_json, '$.employerLegalEntityId') AS employer_legal_entity_id
FROM company_governance_resource_periods employment
WHERE employment.resource_type = 'employment'
  AND json_type(employment.attributes_json, '$.employerLegalEntityId') IS NOT NULL
  AND json_type(employment.attributes_json, '$.employerLegalEntityId') <> 'null'
  AND (
    json_type(employment.attributes_json, '$.employerLegalEntityId') <> 'text'
    OR NOT EXISTS (
      SELECT 1 FROM company_resource_revisions identity
      WHERE identity.organization_id = employment.organization_id
        AND identity.resource_type = 'legal-entity' AND identity.state = 'active'
        AND identity.resource_id = json_extract(employment.attributes_json, '$.employerLegalEntityId')
    )
    OR (
      json_extract(employment.attributes_json, '$.status') IN ('ACTIVE', 'ON_LEAVE')
      AND NOT EXISTS (
        SELECT 1 FROM company_governance_resource_coverage employer
        WHERE employer.organization_id = employment.organization_id AND employer.resource_type = 'legal-entity'
          AND employer.reference_id = json_extract(employment.attributes_json, '$.employerLegalEntityId')
          AND employer.starts_on <= employment.starts_on
          AND (employer.ends_on IS NULL OR (employment.ends_on IS NOT NULL AND employment.ends_on <= employer.ends_on))
      )
    )
  );

SELECT json_extract('{}', 'company_employment_employer_reference_invalid')
FROM company_employment_employer_reference_violations LIMIT 1;

CREATE TRIGGER company_employment_employer_commit_guard
BEFORE UPDATE OF revision ON company_organizations
BEGIN
  SELECT RAISE(ABORT, 'company_employment_employer_reference_invalid')
  WHERE EXISTS (
    SELECT 1 FROM company_employment_employer_reference_violations WHERE organization_id = NEW.id
  );
END;

CREATE VIEW company_employment_contract_term_violations AS
SELECT organization_id, resource_id, revision
FROM company_resource_revisions
WHERE resource_type = 'employment'
  AND json_type(attributes_json, '$.contractTerm') IS NOT NULL
  AND json_type(attributes_json, '$.contractTerm') <> 'null'
  AND NOT coalesce(
    json_type(attributes_json, '$.contractTerm') = 'object'
    AND json_type(attributes_json, '$.contractTerm.kind') = 'text'
    AND json_type(attributes_json, '$.contractTerm.startsOn') = 'text'
    AND json_extract(attributes_json, '$.contractTerm.startsOn') GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
    AND date(json_extract(attributes_json, '$.contractTerm.startsOn'), '+0 days') = json_extract(attributes_json, '$.contractTerm.startsOn')
    AND (
      (
        json_extract(attributes_json, '$.contractTerm.kind') = 'INDEFINITE'
        AND (SELECT count(*) FROM json_each(attributes_json, '$.contractTerm')) = 2
        AND NOT EXISTS (SELECT 1 FROM json_each(attributes_json, '$.contractTerm') WHERE key NOT IN ('kind', 'startsOn'))
      )
      OR (
        json_extract(attributes_json, '$.contractTerm.kind') = 'FIXED_TERM'
        AND (SELECT count(*) FROM json_each(attributes_json, '$.contractTerm')) = 3
        AND NOT EXISTS (SELECT 1 FROM json_each(attributes_json, '$.contractTerm') WHERE key NOT IN ('kind', 'startsOn', 'endsBefore'))
        AND json_type(attributes_json, '$.contractTerm.endsBefore') = 'text'
        AND json_extract(attributes_json, '$.contractTerm.endsBefore') GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
        AND date(json_extract(attributes_json, '$.contractTerm.endsBefore'), '+0 days') = json_extract(attributes_json, '$.contractTerm.endsBefore')
        AND json_extract(attributes_json, '$.contractTerm.startsOn') < json_extract(attributes_json, '$.contractTerm.endsBefore')
      )
    ), 0
  );

SELECT json_extract('{}', 'company_employment_contract_term_invalid')
FROM company_employment_contract_term_violations LIMIT 1;

CREATE TRIGGER company_employment_contract_term_insert_guard
AFTER INSERT ON company_resource_revisions
WHEN NEW.resource_type = 'employment'
BEGIN
  SELECT RAISE(ABORT, 'company_employment_contract_term_invalid')
  WHERE EXISTS (
    SELECT 1 FROM company_employment_contract_term_violations
    WHERE organization_id = NEW.organization_id AND resource_id = NEW.resource_id AND revision = NEW.revision
  );
END;
