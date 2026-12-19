import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { openTaskApprovalGuard } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { type SystemTaskApprovalTarget } from "@open-base/core/system/workflow/interface/ports/task-approval"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"

type Context = Readonly<{ database: D1Database; approvalTask?: SystemTaskApprovalTarget }>

/** 従業員番号は可変。公開対応と移行中の旧対応が指す従業員を保存直前に再検査する。 */
function snapshotSql(references: string): SQL {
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

/** Companyの資格参照とSystemの判断保存の間に起きた変更を、同じbatch内で拒否する。 */
export class CompanyAuthoritySnapshotGuardAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findSnapshot(): Promise<string | Error> {
    try {
      const snapshot = await toD1Statement(
        this.c.database,
        snapshotSql(JSON.stringify({ employeeCodes: [], accountIds: [] })),
      ).first<string>("snapshot")
      return snapshot ?? new Error("Company authority snapshot is unavailable")
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("Company authority snapshot is unavailable")
    }
  }

  async prepare(
    input: Readonly<{
      employeeCodes: ReadonlyArray<string>
      accountIds: ReadonlyArray<AccountId>
    }>,
  ): Promise<D1PreparedStatement | Error> {
    try {
      const references = JSON.stringify({
        employeeCodes: [...new Set(input.employeeCodes)].sort(),
        accountIds: [...new Set(input.accountIds)].sort(),
      })
      const snapshot = await toD1Statement(this.c.database, snapshotSql(references)).first<string>(
        "snapshot",
      )

      if (snapshot === null) return new Error("Company authority snapshot is unavailable")

      return openTaskApprovalGuard({
        env: { DB: this.c.database },
        approvalTask: this.c.approvalTask,
      }).prepare(
        sql`SELECT CASE WHEN snapshot = ${snapshot} THEN 1 ELSE json_extract('', '$') END AS ok FROM (${snapshotSql(references)})`,
      )
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to capture Company authority snapshot", { cause })
    }
  }
}
