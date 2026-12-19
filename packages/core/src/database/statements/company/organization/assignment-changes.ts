import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@/contexts/company/ledger/domain/definitions/company-organization-identity.definition"

/** 同一バッチに組み込む文を準備する。実行と監査は呼び出し元がまとめる。 */
export const assignmentChanges = Object.freeze({
  prepareBindReportingRelation(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_personnel_reporting_bindings
            (resource_id, employee_id, employment_id, organization_unit_id, assignment_type, recorded_by_action_id)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6)`)
  },

  prepareBindAssignment(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_assignment_resource_bindings
          (resource_id, organization_id, employee_id, resource_revision, recorded_at)
          VALUES (?1, '${COMPANY_DEFAULT_ORGANIZATION_ID}', ?2, ?3, ?4)
          ON CONFLICT (resource_id) DO UPDATE SET resource_revision = excluded.resource_revision, recorded_at = excluded.recorded_at`)
  },

  prepareBindAssignmentPeriod(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_assignment_period_bindings
            (period_id, resource_id, period_revision, source_revision) VALUES (?1, ?2, ?3, ?4)
            ON CONFLICT (period_id) DO UPDATE SET period_revision = excluded.period_revision, source_revision = excluded.source_revision`)
  },

  prepareAppendAssignmentPeriod(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_organization_assignment_period_versions
             (period_id, revision, employment_id, employee_id, organization_unit_id,
              assignment_type, position_title, manager_employee_id, starts_on, ends_on,
              is_void, recorded_by_action_id, recorded_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`)
  },

  prepareAppendResponsibilityPeriod(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_organization_responsibility_period_versions
             (period_id, revision, employment_id, employee_id, organization_unit_id,
              responsibility_type,
              starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?11, ?6, ?7, ?8, ?9, ?10)`)
  },

  prepareRegisterOrganizationChange(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_organization_change_operations
             (id, expected_revision, change_count, applied_count,
              resulting_revision, status, recorded_at, actor_account_id,
              reason, evidence_references_json)
           VALUES (?1, ?2, ?3, 0, ?2 + ?3, 'PENDING', ?4, ?5, ?6, ?7)`)
  },

  prepareCompleteOrganizationChange(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE company_organization_change_operations
           SET status = 'COMPLETED'
           WHERE id = ?1 AND status = 'PENDING'`)
  },
})
