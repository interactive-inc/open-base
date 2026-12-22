import type { Context } from "@open-base/core/lib/database/execution-context"
import type { z } from "zod"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { preservedRecordSearchSchema } from "@open-base/core/system/record/lib/preservation/record-preservation-input"
import { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"

type OperationOptions = Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>
type Search = z.output<typeof preservedRecordSearchSchema> & Readonly<{ accountId: string }>

/** 候補を小分けに取得し、期限を含む最終的な開示判定はDomainへ委ねる。 */
export class SearchPreservedRecordsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findCandidates(options: OperationOptions, search: Search, after: string | null) {
    if (options.assertions.length === 0) {
      return new Error("record authorization is required")
    }

    const query = toD1Statement(
      this.c.env.DB,
      sql`
      SELECT r.id, r.snapshot_json AS record_json, p.snapshot_json AS policy_json
      FROM system_preserved_records r
      JOIN system_record_disclosure_policies p ON p.id = r.disclosure_policy_id AND p.record_id = r.id
      WHERE NOT EXISTS (
        SELECT 1 FROM system_record_disclosure_policies newer
        WHERE newer.id = p.id AND newer.revision > p.revision
      )
      AND (${after} IS NULL OR r.id > ${after})
      AND (${search.sourceNamespace} IS NULL OR json_extract(r.snapshot_json, '$.source.sourceNamespace') = ${search.sourceNamespace})
      AND (${search.ownerContext} IS NULL OR json_extract(r.snapshot_json, '$.source.ownerContext') = ${search.ownerContext})
      AND (${search.recordKind} IS NULL OR json_extract(r.snapshot_json, '$.source.recordKind') = ${search.recordKind})
      AND (${search.sourceRecordId} IS NULL OR json_extract(r.snapshot_json, '$.source.recordId') = ${search.sourceRecordId})
      AND json_extract(p.snapshot_json, '$.status') = 'active'
      AND EXISTS (
        SELECT 1 FROM json_each(p.snapshot_json, '$.grants') grant_entry
        WHERE json_extract(grant_entry.value, '$.accountId') = ${search.accountId}
        AND EXISTS (SELECT 1 FROM json_each(grant_entry.value, '$.actions') a WHERE a.value = ${search.action})
        AND EXISTS (SELECT 1 FROM json_each(grant_entry.value, '$.purposes') purpose WHERE purpose.value = ${search.purpose})
      )
      ORDER BY r.id ASC LIMIT 51
    `,
    )

    try {
      const statements = [...options.assertions, query]

      const batch = await this.c.env.DB.batch<{
        id: string
        record_json: string
        policy_json: string
      }>(statements)

      if (batch.length !== statements.length || batch.some((result) => !result.success)) {
        return new Error("preserved record search failed")
      }

      const rows = batch.at(-1)?.results

      if (rows === undefined) {
        return new Error("preserved record search result is missing")
      }

      const candidates = []

      for (const row of rows) {
        const record = PreservedRecordEntity.create(JSON.parse(row.record_json))
        const policy = PreservedRecordDisclosurePolicyEntity.create(JSON.parse(row.policy_json))

        if (record instanceof Error || policy instanceof Error) {
          return new Error("stored preserved record search result is invalid")
        }

        if (
          record.id !== row.id ||
          policy.recordId !== row.id ||
          policy.id !== record.disclosurePolicyId
        ) {
          return new Error("stored preserved record disclosure does not match")
        }

        candidates.push(Object.freeze({ record, policy }))
      }

      return Object.freeze(candidates)
    } catch (cause) {
      return new Error("preserved record search failed", { cause })
    }
  }
}
