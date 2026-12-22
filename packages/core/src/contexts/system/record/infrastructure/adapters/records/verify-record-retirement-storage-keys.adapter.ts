import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenTaskApprovalGuard } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { ReadRecordKeyFingerprintsAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/read-record-key-fingerprints.adapter"
import { type SystemTaskApprovalTarget } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { sql } from "drizzle-orm"
import { VerifyRecordRetirementCoverageAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-record-retirement-coverage.adapter"

type OperationOptions = Readonly<{
  env: Readonly<{ ATTACHMENT_KEKS?: string }>
  assertions: ReadonlyArray<D1PreparedStatement>
  approvalTask?: SystemTaskApprovalTarget
}>

/** ページ検査時に使った鍵が現在も同じ設定で存在することを確認する。未使用の鍵の追加は妨げない。 */
export class VerifyRecordRetirementStorageKeysAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async verify(options: OperationOptions, input: unknown) {
    const coverage = await new VerifyRecordRetirementCoverageAdapter(this.c).verify(options, input)

    if (coverage instanceof Error) {
      return coverage
    }

    try {
      const keys = await new ReadRecordKeyFingerprintsAdapter(this.c).read({
        env: options.env,
        assertions: coverage.assertions,
        query: sql`SELECT DISTINCT json_extract(key.value,'$.version') AS version
        FROM system_record_retirement_receipts receipt, json_each(receipt.snapshot_json,'$.storageKeys') key
        WHERE receipt.plan_id=${coverage.planId} ORDER BY version`,
      })

      if (keys instanceof Error) {
        return keys
      }

      const guard = new OpenTaskApprovalGuard(this.c).withAuthorization(options).prepare(
        sql`SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM system_record_retirement_receipts receipt WHERE receipt.plan_id=${coverage.planId}
          AND (json_type(receipt.snapshot_json,'$.storageKeys') IS NOT 'array' OR EXISTS (
            SELECT 1 FROM json_each(receipt.snapshot_json,'$.storageKeys') expected WHERE NOT EXISTS (
              SELECT 1 FROM json_each(${JSON.stringify(keys.fingerprints)}) current
              WHERE json_extract(current.value,'$.version') IS json_extract(expected.value,'$.version')
                AND json_extract(current.value,'$.digest') IS json_extract(expected.value,'$.digest')
            )
          ))
      ) THEN 1 ELSE json_extract('{}','retirement_storage_keys_changed') END`,
      )

      const assertions = Object.freeze([...coverage.assertions, guard])
      const checked = await this.c.env.DB.batch([...assertions])

      if (checked.length !== assertions.length || checked.some((check) => !check.success)) {
        return new Error("retirement storage keys changed")
      }

      return Object.freeze({ coverage, assertions })
    } catch (cause) {
      return new Error("retirement storage keys unavailable", { cause })
    }
  }
}
