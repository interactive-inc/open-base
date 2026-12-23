import { sql, type SQL } from "drizzle-orm"

/** 同一バッチに組み込む文を値ごと組み立てる。実行と監査は呼び出し元がまとめる。 */
export const workforceChanges = Object.freeze({
  bindEmployment(
    input: Readonly<{
      resourceId: string
      organizationId: string
      employeeId: string
      resourceRevision: number
      lifecycleRevision: number
      lastActionId: string
    }>,
  ): SQL {
    return sql`INSERT INTO company_workforce_resource_bindings
        (resource_type, resource_id, organization_id, employee_id, resource_revision, lifecycle_revision, last_action_id)
        VALUES ('employment', ${input.resourceId}, ${input.organizationId}, ${input.employeeId}, ${input.resourceRevision}, ${input.lifecycleRevision}, ${input.lastActionId})
        ON CONFLICT (resource_type, resource_id) DO UPDATE SET resource_revision = excluded.resource_revision,
          lifecycle_revision = excluded.lifecycle_revision, last_action_id = excluded.last_action_id
        WHERE company_workforce_resource_bindings.organization_id = excluded.organization_id
          AND company_workforce_resource_bindings.employee_id = excluded.employee_id`
  },

  checkWorkforceRevision(
    input: Readonly<{ employeeId: string; resourceRevision: number; lifecycleRevision: number }>,
  ): SQL {
    return sql`UPDATE company_workforce_resource_bindings SET lifecycle_revision = lifecycle_revision
          WHERE resource_type = 'employee' AND resource_id = ${input.employeeId} AND resource_revision = ${input.resourceRevision} AND lifecycle_revision = ${input.lifecycleRevision}`
  },

  advanceWorkforceRevision(
    input: Readonly<{ lifecycleRevision: number; employeeId: string; organizationId: string }>,
  ): SQL {
    return sql`UPDATE company_workforce_resource_bindings SET lifecycle_revision = ${input.lifecycleRevision}
        WHERE employee_id = ${input.employeeId} AND organization_id = ${input.organizationId}`
  },
})
