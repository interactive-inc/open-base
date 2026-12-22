import { verificationPlanFields } from "@open-base/core/system/record/lib/preservation/record-retirement-verification-plan-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { OpenTaskApprovalGuard } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { type SystemTaskApprovalTarget } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { z } from "zod"
import { RecordRetirementVerificationPlanRepository } from "@open-base/core/system/record/infrastructure/repositories/records/record-retirement-verification-plan.repository"
import { RecordRetirementVerificationReceiptRepository } from "@open-base/core/system/record/infrastructure/repositories/records/record-retirement-verification-receipt.repository"
import { RecordSourceFreezeRepository } from "@open-base/core/system/record/infrastructure/repositories/records/record-source-freeze.repository"

type OperationOptions = Readonly<{
  assertions: ReadonlyArray<D1PreparedStatement>
  approvalTask?: SystemTaskApprovalTarget
}>
type CompletedCoverage = Readonly<{
  planId: string
  planDigest: string
  totalPages: number
  terminalReceiptId: string
  terminalReceiptDigest: string
  snapshotJson: string
}>

function completedSql(v: CompletedCoverage): SQL {
  return sql`SELECT 1 FROM system_record_retirement_plans plan
  JOIN system_record_source_freezes freeze ON freeze.id=plan.freeze_id AND freeze.revision=1
  JOIN system_record_retirement_receipts terminal ON terminal.plan_id=plan.id AND terminal.ordinal=${v.totalPages}
  WHERE plan.id=${v.planId} AND plan.digest=${v.planDigest} AND plan.snapshot_json IS ${v.snapshotJson}
    AND terminal.id=${v.terminalReceiptId} AND terminal.digest=${v.terminalReceiptDigest}
    AND (SELECT count(*) FROM system_record_retirement_receipts WHERE plan_id=plan.id)=${v.totalPages}
    AND NOT EXISTS (
      SELECT 1 FROM system_record_retirement_receipts current
      LEFT JOIN system_record_retirement_receipts previous ON previous.plan_id=current.plan_id AND previous.ordinal=current.ordinal-1
      LEFT JOIN system_record_coverage_pages page ON page.id=current.coverage_page_id
      WHERE current.plan_id=plan.id AND (
        json_extract(current.snapshot_json,'$.planDigest') IS NOT plan.digest
        OR page.id IS NULL OR page.freeze_id IS NOT plan.freeze_id
        OR page.digest IS NOT json_extract(current.snapshot_json,'$.coveragePageDigest')
        OR (current.ordinal=1 AND json_type(current.snapshot_json,'$.previousReceiptDigest') IS NOT 'null')
        OR (current.ordinal>1 AND (previous.id IS NULL
          OR previous.digest IS NOT json_extract(current.snapshot_json,'$.previousReceiptDigest')
          OR julianday(json_extract(current.snapshot_json,'$.checkedAt')) < julianday(json_extract(previous.snapshot_json,'$.checkedAt'))))
      )
    )`
}

/** 固定した計画の検査結果が先頭から終端まで揃うことを検査する。現在の保持状態と撤去許可は表さない。 */
export class VerifyRecordRetirementCoverageAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async verify(options: OperationOptions, input: unknown) {
    const parsed = z
      .strictObject({ planId: z.uuid(), planDigest: z.string().regex(/^[0-9a-f]{64}$/) })
      .safeParse(input)

    if (!parsed.success) {
      return parsed.error
    }

    if (options.assertions.length === 0) {
      return new Error("retirement coverage authorization required")
    }

    const plan = await new RecordRetirementVerificationPlanRepository(this.c).find(
      options,
      parsed.data.planId,
    )

    if (plan instanceof Error) {
      return plan
    }

    if (plan === null || plan.digest !== parsed.data.planDigest) {
      return new Error("retirement plan differs")
    }

    const generation = await new RecordSourceFreezeRepository(this.c).prepareActiveGeneration(
      options,
      {
        id: plan.freezeId,
        sourceNamespace: plan.sourceNamespace,
        ownerContext: plan.ownerContext,
      },
    )

    if (generation instanceof Error) {
      return generation
    }

    const terminal = await new RecordRetirementVerificationReceiptRepository(this.c).findLatest(
      {
        assertions: generation.assertions,
      },
      plan.id,
    )

    if (terminal instanceof Error) {
      return terminal
    }

    if (
      terminal === null ||
      terminal.ordinal !== plan.totalPages ||
      terminal.planDigest !== plan.digest
    ) {
      return new Error("retirement verification is incomplete")
    }

    const guard = new OpenTaskApprovalGuard(this.c).withAuthorization(options).prepare(
      sql`SELECT CASE WHEN EXISTS (${completedSql({
        planId: plan.id,
        planDigest: plan.digest,
        totalPages: plan.totalPages,
        terminalReceiptId: terminal.id,
        terminalReceiptDigest: terminal.digest,
        snapshotJson: JSON.stringify(verificationPlanFields(plan)),
      })}) THEN 1
      ELSE json_extract('{}','retirement_verification_changed') END`,
    )

    const assertions = Object.freeze([...generation.assertions, guard])

    try {
      const checked = await this.c.env.DB.batch([...assertions])

      if (checked.length !== assertions.length || checked.some((check) => !check.success)) {
        return new Error("retirement verification coverage unavailable")
      }

      return Object.freeze({
        planId: plan.id,
        planDigest: plan.digest,
        totalPages: plan.totalPages,
        terminalReceiptId: terminal.id,
        terminalReceiptDigest: terminal.digest,
        checkedThrough: terminal.checkedAt,
        assertions,
      })
    } catch (cause) {
      return new Error("retirement verification coverage unavailable", { cause })
    }
  }
}
