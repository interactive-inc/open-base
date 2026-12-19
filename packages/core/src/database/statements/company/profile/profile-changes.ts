import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@/contexts/company/kernel/domain/definitions/company-organization-identity.definition"

/** 同一バッチに組み込む文を準備する。実行と監査は呼び出し元がまとめる。 */
export const profileChanges = Object.freeze({
  prepareLinkBootstrapEmployee(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_account_employee_links (account_id, employee_id)
           VALUES (?1, ?2)`)
  },

  prepareRegisterBootstrapProfile(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_account_profiles
             (organization_id, account_id, display_name, created_at, updated_at)
           VALUES ('${COMPANY_DEFAULT_ORGANIZATION_ID}', ?1, ?2, ?3, ?3)`)
  },

  prepareLinkEmployee(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_account_employee_links (account_id, employee_id)
        SELECT ?1, ?2 WHERE NOT EXISTS (
          SELECT 1 FROM company_account_employee_links WHERE account_id = ?1 OR employee_id = ?2)`)
  },

  prepareRenameAccountProfile(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE company_account_profiles
        SET display_name = ?1, updated_at = max(updated_at, ?2)
        WHERE organization_id = ?3 AND account_id IN (
          SELECT link.account_id FROM company_account_employee_resource_bindings AS link
          JOIN company_workforce_resource_bindings AS binding ON binding.employee_id = link.employee_id
          JOIN company_resource_heads AS employee ON employee.organization_id = binding.organization_id
            AND employee.resource_type = 'employee' AND employee.resource_id = binding.resource_id
          WHERE binding.resource_type = 'employee' AND binding.organization_id = ?3
            AND link.organization_id = ?3
            AND json_extract(employee.attributes_json, '$.personId') = ?4
        )`)
  },
})
