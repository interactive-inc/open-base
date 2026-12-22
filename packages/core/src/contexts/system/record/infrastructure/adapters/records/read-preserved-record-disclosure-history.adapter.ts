import { disclosurePolicyFields } from "@open-base/core/system/record/lib/preservation/preserved-record-disclosure-policy-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"

type OperationOptions = Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>
function historySql(policyId: string) {
  return sql`SELECT json_group_array(json(snapshot_json)) AS history FROM (
  SELECT snapshot_json FROM system_record_disclosure_policies WHERE id = ${policyId} ORDER BY revision
)`
}

/** 原記録に属する開示設定を初版から取得し、版の欠損や取得後の更新を検出する。 */
export class ReadPreservedRecordDisclosureHistoryAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(options: OperationOptions, record: PreservedRecordEntity) {
    if (options.assertions.length === 0) {
      return new Error("disclosure history authorization is required")
    }

    try {
      const batches = await this.c.env.DB.batch<{ history: string }>([
        ...options.assertions,
        toD1Statement(this.c.env.DB, historySql(record.disclosurePolicyId)),
      ])

      if (
        batches.length !== options.assertions.length + 1 ||
        batches.some((batch) => !batch.success)
      ) {
        return new Error("disclosure history unavailable")
      }

      const history = batches.at(-1)?.results.at(0)?.history

      if (typeof history !== "string") {
        return new Error("disclosure history unavailable")
      }

      const snapshots: unknown = JSON.parse(history)

      if (!Array.isArray(snapshots) || snapshots.length < record.disclosurePolicyRevision) {
        return new Error("original disclosure revision is missing")
      }

      const policies: PreservedRecordDisclosurePolicyEntity[] = []

      for (const snapshot of snapshots) {
        const policy = PreservedRecordDisclosurePolicyEntity.create(snapshot)

        if (policy instanceof Error) {
          return policy
        }

        const previous = policies.at(-1)

        if (
          policy.id !== record.disclosurePolicyId ||
          policy.recordId !== record.id ||
          policy.revision !== policies.length + 1 ||
          (previous !== undefined &&
            Date.parse(previous.publishedAt) > Date.parse(policy.publishedAt))
        ) {
          return new Error("disclosure history is inconsistent")
        }

        policies.push(policy)
      }

      return Object.freeze({
        policies: Object.freeze(policies.map((item) => disclosurePolicyFields(item))),
        guard: toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM (${historySql(record.disclosurePolicyId)}) current WHERE current.history = ${history}
        ) THEN 1 ELSE json_extract('{}', 'record_disclosure_history_changed') END`,
        ),
      })
    } catch (cause) {
      return new Error("disclosure history unavailable", { cause })
    }
  }
}
