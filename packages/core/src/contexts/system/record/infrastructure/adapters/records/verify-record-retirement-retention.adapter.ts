import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { OpenTaskApprovalGuard } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { type SystemTaskApprovalTarget } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { VerifyRecordRetirementCoverageAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-record-retirement-coverage.adapter"

type OperationOptions = Readonly<{
  assertions: ReadonlyArray<D1PreparedStatement>
  approvalTask?: SystemTaskApprovalTarget
}>

/** 全検査ページの保全先について元の承認済み保持を再検査する。原記録や開示資格の検査は行わない。 */
export class VerifyRecordRetirementRetentionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async verify(options: OperationOptions, input: unknown, at: Date) {
    if (!Number.isSafeInteger(at.getTime()) || at.getTime() < 0) {
      return new Error("retirement retention time invalid")
    }

    const coverage = await new VerifyRecordRetirementCoverageAdapter(this.c).verify(options, input)

    if (coverage instanceof Error) {
      return coverage
    }

    const guard = new OpenTaskApprovalGuard(this.c).withAuthorization(options).prepare(
      sql`WITH evaluation AS (
      SELECT max(${at.getTime()},CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) AS at
    ) SELECT CASE WHEN NOT EXISTS (
      SELECT 1 FROM system_record_retirement_plans plan
      JOIN json_each(plan.snapshot_json,'$.coverage') kind
      JOIN system_record_coverage_entries entry ON entry.freeze_id=plan.freeze_id
        AND entry.record_kind IS json_extract(kind.value,'$.recordKind')
      LEFT JOIN system_preserved_records record ON record.id=entry.preserved_record_id
      LEFT JOIN system_attachment_preservations hold ON hold.id=record.preservation_id
      LEFT JOIN system_attachments attachment ON attachment.id=record.attachment_id
      WHERE plan.id=${coverage.planId} AND (
        record.id IS NULL OR hold.id IS NULL OR attachment.id IS NULL
        OR hold.attachment_id IS NOT record.attachment_id
        OR hold.plaintext_sha256 IS NOT json_extract(record.snapshot_json,'$.attachmentDigest')
        OR hold.created_by_account_id IS NOT json_extract(record.snapshot_json,'$.actorAccountId')
        OR strftime('%Y-%m-%dT%H:%M:%fZ',hold.created_at/1000.0,'unixepoch') IS NOT json_extract(record.snapshot_json,'$.finalizedAt')
        OR hold.revision<>1 OR hold.released_at IS NOT NULL OR hold.created_at>(SELECT at FROM evaluation)
        OR (hold.kind<>'hold' AND (hold.retain_until IS NULL OR hold.retain_until<=(SELECT at FROM evaluation)))
        OR attachment.status<>'linked' OR attachment.erased_at IS NOT NULL
        OR attachment.wrapped_dek IS NULL OR attachment.wrapped_dek_iv IS NULL
        OR attachment.plaintext_sha256 IS NOT hold.plaintext_sha256
      )
    ) THEN 1 ELSE json_extract('{}','record_retirement_retention_changed') END`,
    )

    const assertions = Object.freeze([...coverage.assertions, guard])

    try {
      const checked = await this.c.env.DB.batch([...assertions])

      if (checked.length !== assertions.length || checked.some((check) => !check.success)) {
        return new Error("retirement retention unavailable")
      }

      return Object.freeze({ coverage, assertions })
    } catch (cause) {
      return new Error("retirement retention unavailable", { cause })
    }
  }
}
