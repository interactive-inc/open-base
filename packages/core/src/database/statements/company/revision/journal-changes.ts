import { sql, type SQL } from "drizzle-orm"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"

/** 同一バッチに組み込む文を値ごと組み立てる。実行と監査は呼び出し元がまとめる。 */
export const journalChanges = Object.freeze({
  recordAdoptionReceipt(
    input: Readonly<{
      commandId: string
      fingerprint: string
      expectedRevision: number
      organizationRevision: number
      recordedAt: number
    }>,
  ): SQL {
    return sql`INSERT INTO company_command_receipts
          (organization_id, command_id, fingerprint, expected_revision, organization_revision, recorded_at)
          VALUES (${COMPANY_DEFAULT_ORGANIZATION_ID}, ${input.commandId}, ${input.fingerprint}, ${input.expectedRevision}, ${input.organizationRevision}, ${input.recordedAt})`
  },

  advanceAdoptionRevision(
    input: Readonly<{ revision: number; updatedAt: number; expectedRevision: number }>,
  ): SQL {
    return sql`UPDATE company_organizations SET revision = ${input.revision}, updated_at = ${input.updatedAt}
          WHERE id = ${COMPANY_DEFAULT_ORGANIZATION_ID} AND revision = ${input.expectedRevision}`
  },

  appendCorrection(
    input: Readonly<{ payload: string; organizationRevision: number; commandId: string }>,
  ): SQL {
    return sql`INSERT INTO company_resource_revisions
          (organization_id, resource_type, resource_id, revision, organization_revision,
           state, effective_from, effective_to, attributes_json, command_id, actor_account_id, reason, recorded_at)
          SELECT ${COMPANY_DEFAULT_ORGANIZATION_ID}, json_extract(value, '$.type'), json_extract(value, '$.id'),
            json_extract(value, '$.revision'), ${input.organizationRevision}, json_extract(value, '$.state'),
            json_extract(value, '$.effectiveFrom'), json_extract(value, '$.effectiveTo'),
            json_extract(value, '$.attributesJson'), ${input.commandId}, json_extract(value, '$.actorAccountId'),
            json_extract(value, '$.reason'), json_extract(value, '$.recordedAt')
          FROM json_each(${input.payload})`
  },

  advanceCorrectionHead(input: Readonly<{ payload: string; organizationRevision: number }>): SQL {
    return sql`INSERT INTO company_resource_heads
          (organization_id, resource_type, resource_id, revision, organization_revision,
           state, effective_from, effective_to, attributes_json, updated_at)
          SELECT ${COMPANY_DEFAULT_ORGANIZATION_ID}, json_extract(value, '$.type'), json_extract(value, '$.id'),
            json_extract(value, '$.revision'), ${input.organizationRevision}, json_extract(value, '$.state'),
            json_extract(value, '$.effectiveFrom'), json_extract(value, '$.effectiveTo'),
            json_extract(value, '$.attributesJson'), json_extract(value, '$.recordedAt')
          FROM json_each(${input.payload}) WHERE true
          ON CONFLICT (organization_id, resource_type, resource_id) DO UPDATE SET
            revision = excluded.revision, organization_revision = excluded.organization_revision,
            state = excluded.state, effective_from = excluded.effective_from,
            effective_to = excluded.effective_to, attributes_json = excluded.attributes_json,
            updated_at = excluded.updated_at`
  },

  advanceImportRevision(
    input: Readonly<{ organizationId: string; updatedAt: number; expectedRevision: number }>,
  ): SQL {
    return sql`UPDATE company_organizations SET revision = revision + 1, updated_at = ${input.updatedAt} WHERE id = ${input.organizationId} AND revision = ${input.expectedRevision}`
  },
})
