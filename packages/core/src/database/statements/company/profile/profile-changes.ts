import { sql, type SQL } from "drizzle-orm"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"

/** 同一バッチに組み込む文を値ごと組み立てる。実行と監査は呼び出し元がまとめる。 */
export const profileChanges = Object.freeze({
  linkBootstrapEmployee(input: Readonly<{ accountId: string; employeeId: string }>): SQL {
    return sql`INSERT INTO company_account_employee_links (account_id, employee_id)
           VALUES (${input.accountId}, ${input.employeeId})`
  },

  registerBootstrapProfile(
    input: Readonly<{ accountId: string; displayName: string; recordedAt: number }>,
  ): SQL {
    return sql`INSERT INTO company_account_profiles
             (organization_id, account_id, display_name, created_at, updated_at)
           VALUES (${COMPANY_DEFAULT_ORGANIZATION_ID}, ${input.accountId}, ${input.displayName}, ${input.recordedAt}, ${input.recordedAt})`
  },

  linkEmployee(input: Readonly<{ accountId: string; employeeId: string }>): SQL {
    return sql`INSERT INTO company_account_employee_links (account_id, employee_id)
        SELECT ${input.accountId}, ${input.employeeId} WHERE NOT EXISTS (
          SELECT 1 FROM company_account_employee_links WHERE account_id = ${input.accountId} OR employee_id = ${input.employeeId})`
  },

  renameAccountProfile(
    input: Readonly<{
      displayName: string | null
      updatedAt: number
      organizationId: string
      personId: string
    }>,
  ): SQL {
    return sql`UPDATE company_account_profiles
        SET display_name = ${input.displayName}, updated_at = max(updated_at, ${input.updatedAt})
        WHERE organization_id = ${input.organizationId} AND account_id IN (
          SELECT link.account_id FROM company_account_employee_resource_bindings AS link
          JOIN company_workforce_resource_bindings AS binding ON binding.employee_id = link.employee_id
          JOIN company_resource_heads AS employee ON employee.organization_id = binding.organization_id
            AND employee.resource_type = 'employee' AND employee.resource_id = binding.resource_id
          WHERE binding.resource_type = 'employee' AND binding.organization_id = ${input.organizationId}
            AND link.organization_id = ${input.organizationId}
            AND json_extract(employee.attributes_json, '$.personId') = ${input.personId}
        )`
  },
})
