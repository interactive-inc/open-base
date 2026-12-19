import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@/contexts/company/kernel/domain/definitions/company-organization-identity.definition"

/** 同一バッチに組み込む文を準備する。実行と監査は呼び出し元がまとめる。 */
export const journalChanges = Object.freeze({
  prepareRecordAdoptionReceipt(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_command_receipts
          (organization_id, command_id, fingerprint, expected_revision, organization_revision, recorded_at)
          VALUES ('${COMPANY_DEFAULT_ORGANIZATION_ID}', ?1, ?2, ?3, ?4, ?5)`)
  },

  prepareAdvanceAdoptionRevision(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE company_organizations SET revision = ?1, updated_at = ?2
          WHERE id = '${COMPANY_DEFAULT_ORGANIZATION_ID}' AND revision = ?3`)
  },

  prepareAppendCorrection(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_resource_revisions
          (organization_id, resource_type, resource_id, revision, organization_revision,
           state, effective_from, effective_to, attributes_json, command_id, actor_account_id, reason, recorded_at)
          SELECT '${COMPANY_DEFAULT_ORGANIZATION_ID}', json_extract(value, '$.type'), json_extract(value, '$.id'),
            json_extract(value, '$.revision'), ?2, json_extract(value, '$.state'),
            json_extract(value, '$.effectiveFrom'), json_extract(value, '$.effectiveTo'),
            json_extract(value, '$.attributesJson'), ?3, json_extract(value, '$.actorAccountId'),
            json_extract(value, '$.reason'), json_extract(value, '$.recordedAt')
          FROM json_each(?1)`)
  },

  prepareAdvanceCorrectionHead(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_resource_heads
          (organization_id, resource_type, resource_id, revision, organization_revision,
           state, effective_from, effective_to, attributes_json, updated_at)
          SELECT '${COMPANY_DEFAULT_ORGANIZATION_ID}', json_extract(value, '$.type'), json_extract(value, '$.id'),
            json_extract(value, '$.revision'), ?2, json_extract(value, '$.state'),
            json_extract(value, '$.effectiveFrom'), json_extract(value, '$.effectiveTo'),
            json_extract(value, '$.attributesJson'), json_extract(value, '$.recordedAt')
          FROM json_each(?1) WHERE true
          ON CONFLICT (organization_id, resource_type, resource_id) DO UPDATE SET
            revision = excluded.revision, organization_revision = excluded.organization_revision,
            state = excluded.state, effective_from = excluded.effective_from,
            effective_to = excluded.effective_to, attributes_json = excluded.attributes_json,
            updated_at = excluded.updated_at`)
  },

  prepareAdvanceImportRevision(database: D1Database): D1PreparedStatement {
    return database.prepare(
      "UPDATE company_organizations SET revision = revision + 1, updated_at = ?2 WHERE id = ?1 AND revision = ?3",
    )
  },
})
