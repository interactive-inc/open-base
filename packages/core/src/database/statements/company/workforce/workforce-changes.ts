/** 同一バッチに組み込む文を準備する。実行と監査は呼び出し元がまとめる。 */
export const workforceChanges = Object.freeze({
  prepareBindEmployment(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_workforce_resource_bindings
        (resource_type, resource_id, organization_id, employee_id, resource_revision, lifecycle_revision, last_action_id)
        VALUES ('employment', ?1, ?2, ?3, ?4, ?5, ?6)
        ON CONFLICT (resource_type, resource_id) DO UPDATE SET resource_revision = excluded.resource_revision,
          lifecycle_revision = excluded.lifecycle_revision, last_action_id = excluded.last_action_id
        WHERE company_workforce_resource_bindings.organization_id = excluded.organization_id
          AND company_workforce_resource_bindings.employee_id = excluded.employee_id`)
  },

  prepareCheckWorkforceRevision(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE company_workforce_resource_bindings SET lifecycle_revision = lifecycle_revision
          WHERE resource_type = 'employee' AND resource_id = ?1 AND resource_revision = ?2 AND lifecycle_revision = ?3`)
  },

  prepareAdvanceWorkforceRevision(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE company_workforce_resource_bindings SET lifecycle_revision = ?1
        WHERE employee_id = ?2 AND organization_id = ?3`)
  },
})
