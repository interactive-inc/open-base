import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

export class CompanyAuthoritySnapshotAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 従業員番号は可変。公開対応と移行中の旧対応が指す従業員を保存直前に再検査する。 */
  private snapshotSql(references: string): SQL {
    return sql`SELECT json_array(
  (SELECT revision FROM company_organization_lifecycle_states WHERE id = 1),
  (SELECT count(*) FROM company_organization_change_operations WHERE status = 'PENDING'),
  (SELECT count(*) FROM company_employment_period_versions),
  (SELECT count(*) FROM company_employee_status_period_versions),
  (SELECT count(*) FROM company_organization_unit_period_versions),
  (SELECT count(*) FROM company_organization_assignment_period_versions),
  (SELECT count(*) FROM company_organization_responsibility_period_versions),
  (SELECT count(*) FROM company_personnel_actions),
  (SELECT count(*) FROM company_account_employee_links),
  (SELECT count(*) FROM company_account_employee_resource_bindings),
  (SELECT count(*) FROM company_resource_revisions),
  (SELECT json_group_array(json_array(resource_type, resource_id, organization_id,
    employee_id, resource_revision, lifecycle_revision, last_action_id)) FROM (
    SELECT * FROM company_workforce_resource_bindings
    WHERE employee_id IN (
      SELECT employee_id FROM company_account_employee_resource_bindings
      WHERE account_id IN (SELECT value FROM json_each(${references}, '$.accountIds'))
      UNION
      SELECT employee_id FROM company_account_employee_links
      WHERE account_id IN (SELECT value FROM json_each(${references}, '$.accountIds'))
    ) ORDER BY resource_type, resource_id
  )),
  (SELECT count(*) FROM company_employees),
  (SELECT json_group_array(json_array(id, employee_code)) FROM (
    SELECT id, employee_code FROM company_employees
    WHERE employee_code IN (SELECT value FROM json_each(${references}, '$.employeeCodes'))
      OR id IN (
        SELECT employee_id FROM company_account_employee_resource_bindings
        WHERE account_id IN (SELECT value FROM json_each(${references}, '$.accountIds'))
        UNION
        SELECT employee_id FROM company_account_employee_links
        WHERE account_id IN (SELECT value FROM json_each(${references}, '$.accountIds'))
      )
    ORDER BY id
  ))
) AS snapshot`
  }

  async findSnapshot(
    references = JSON.stringify({ employeeCodes: [], accountIds: [] }),
  ): Promise<string | Error> {
    try {
      const snapshot = await toD1Statement(
        this.c.env.DB,
        this.snapshotSql(references),
      ).first<string>("snapshot")

      return snapshot ?? new Error("Company authority snapshot is unavailable")
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("Company authority snapshot is unavailable")
    }
  }

  requireUnchanged(references: string, snapshot: string) {
    return sql`SELECT CASE WHEN snapshot = ${snapshot} THEN 1 ELSE json_extract('', '$') END AS ok FROM (${this.snapshotSql(references)})`
  }
}
