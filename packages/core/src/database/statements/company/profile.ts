import { sql, type SQL } from "drizzle-orm"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

/** 同一バッチに組み込む文を値ごと組み立てる。実行と監査は呼び出し元がまとめる。 */
export const profileChanges = Object.freeze({
  registerBootstrapProfile(
    input: Readonly<{ accountId: string; displayName: string; recordedAt: number }>,
  ): SQL {
    return sql`INSERT INTO company_account_profiles
             (organization_id, account_id, display_name, created_at, updated_at)
           VALUES (${CompanyOrganizationIdValue.DEFAULT}, ${input.accountId}, ${input.displayName}, ${input.recordedAt}, ${input.recordedAt})`
  },

  /** 人と、その人の従業員に対応する Account の表示名をそろえる。 */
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
          SELECT CAST(json_extract(link.attributes_json, '$.accountId') AS TEXT)
          FROM company_resource_heads AS employee
          JOIN company_resource_heads AS link ON link.resource_type = 'account-employee-link'
            AND CAST(json_extract(link.attributes_json, '$.employeeId') AS TEXT) = employee.resource_id
            AND link.organization_id = employee.organization_id AND link.state = 'active'
          WHERE employee.organization_id = ${input.organizationId} AND employee.resource_type = 'employee'
            AND json_extract(employee.attributes_json, '$.personId') = ${input.personId}
        )`
  },
})
