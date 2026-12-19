import { openTaskApprovalGuard } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { openAttachmentKekFingerprint } from "@open-base/core/system/attachment/interface/operations/open-attachment-kek-fingerprint"
import { type SystemTaskApprovalTarget } from "@open-base/core/system/workflow/interface/ports/task-approval"
import { z } from "zod"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import { PrepareRecordRetirementCoverageAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/prepare-record-retirement-coverage.adapter"

type Context = SystemD1Context &
  Readonly<{
    env: Readonly<{ ATTACHMENT_KEKS?: string }>
    assertions: ReadonlyArray<D1PreparedStatement>
    approvalTask?: SystemTaskApprovalTarget
  }>

/** ページ検査時に使った鍵が現在も同じ設定で存在することを確認する。未使用の鍵の追加は妨げない。 */
export class PrepareRecordRetirementStorageKeysAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(input: unknown) {
    const coverage = await new PrepareRecordRetirementCoverageAdapter(this.c).prepare(input)
    if (coverage instanceof Error) return coverage
    try {
      const statements = [
        ...coverage.assertions,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT DISTINCT json_extract(key.value,'$.version') AS version
        FROM system_record_retirement_receipts receipt, json_each(receipt.snapshot_json,'$.storageKeys') key
        WHERE receipt.plan_id=${coverage.planId} ORDER BY version`,
        ),
        ...coverage.assertions,
      ]
      const results = await this.c.env.DB.batch(statements)
      if (results.length !== statements.length || results.some((result) => !result.success))
        return new Error("retirement storage key lookup failed")
      const rows = z
        .array(z.object({ version: z.number().int().positive().safe() }))
        .parse(results[coverage.assertions.length]?.results)
      const fingerprints = await openAttachmentKekFingerprint(this.c).prepare(
        rows.map((row) => row.version),
      )
      if (fingerprints instanceof Error) return fingerprints
      const guard = openTaskApprovalGuard(this.c).prepare(
        sql`SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM system_record_retirement_receipts receipt WHERE receipt.plan_id=${coverage.planId}
          AND (json_type(receipt.snapshot_json,'$.storageKeys') IS NOT 'array' OR EXISTS (
            SELECT 1 FROM json_each(receipt.snapshot_json,'$.storageKeys') expected WHERE NOT EXISTS (
              SELECT 1 FROM json_each(${JSON.stringify(fingerprints)}) current
              WHERE json_extract(current.value,'$.version') IS json_extract(expected.value,'$.version')
                AND json_extract(current.value,'$.digest') IS json_extract(expected.value,'$.digest')
            )
          ))
      ) THEN 1 ELSE json_extract('{}','retirement_storage_keys_changed') END`,
      )
      const assertions = Object.freeze([...coverage.assertions, guard])
      const checked = await this.c.env.DB.batch([...assertions])
      if (checked.length !== assertions.length || checked.some((check) => !check.success))
        return new Error("retirement storage keys changed")
      return Object.freeze({ coverage, assertions })
    } catch (cause) {
      return new Error("retirement storage keys unavailable", { cause })
    }
  }
}
