import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

/** 業務の経路では作れない版を、台帳へ直接置く。会社の版は進めず、今日の表は台帳から読み直させる。 */
export async function storeLedgerVersions(
  database: D1Database,
  versions: ReadonlyArray<CompanyResourceDraft>,
): Promise<void> {
  await database.batch([
    ...versions.flatMap((version) => {
      const values = [
        version.organizationId,
        version.type,
        version.id,
        version.revision,
        version.state,
        version.effectiveFrom,
        version.effectiveTo,
        JSON.stringify(version.attributes),
      ]

      const receipt = `(SELECT command_id FROM company_command_receipts
        WHERE organization_id = ?1 ORDER BY organization_revision DESC LIMIT 1)`
      const organization = "(SELECT revision FROM company_organizations WHERE id = ?1)"

      return [
        database
          .prepare(
            `INSERT INTO company_resource_revisions
               (organization_id, resource_type, resource_id, revision, organization_revision, state,
                effective_from, effective_to, attributes_json, command_id, actor_account_id, reason, recorded_at)
             VALUES (?1, ?2, ?3, ?4, ${organization}, ?5, ?6, ?7, ?8, ${receipt},
               '5b3d7ccc-33e7-4afb-935e-d89535c31674', 'imported', 0)`,
          )
          .bind(...values),
        database
          .prepare(
            `INSERT INTO company_resource_heads
               (organization_id, resource_type, resource_id, revision, organization_revision, state,
                effective_from, effective_to, attributes_json, updated_at)
             VALUES (?1, ?2, ?3, ?4, ${organization}, ?5, ?6, ?7, ?8, 0)
             ON CONFLICT (organization_id, resource_type, resource_id) DO UPDATE SET
               revision = excluded.revision, state = excluded.state,
               effective_from = excluded.effective_from, effective_to = excluded.effective_to,
               attributes_json = excluded.attributes_json`,
          )
          .bind(...values),
      ]
    }),
    database.prepare("UPDATE company_organizations SET projected_on = NULL"),
  ])
}
