import { verificationPlanFields } from "@open-base/core/system/record/lib/preservation/record-retirement-verification-plan-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { RecordRetirementVerificationPlanEntity } from "@open-base/core/system/record/domain/entities/record-retirement-verification-plan.entity"

type OperationOptions = Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>

/** 検査対象を監査と同時に固定し、再開時に保存した計画のdigestを検査する。 */
export class RecordRetirementVerificationPlanRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  withAuthorization(options: OperationOptions) {
    return Object.freeze({
      append: this.append.bind(this, options),
      find: this.find.bind(this, options),
    })
  }

  async append(
    options: OperationOptions,
    plan: RecordRetirementVerificationPlanEntity,
  ): Promise<"written" | "conflict" | Error> {
    if (options.assertions.length === 0) {
      return new Error("retirement plan authorization required")
    }

    const audit = plan.audit()

    if (audit instanceof Error) {
      return audit
    }

    try {
      const statements = [
        ...options.assertions,
        ...new SystemAuditWriter(this.c).prepareAppend(audit),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_record_retirement_plans
          (id,freeze_id,digest,audit_event_id,snapshot_json) VALUES (${plan.id},${plan.freezeId},${plan.digest},${plan.auditEventId},${JSON.stringify(verificationPlanFields(plan))})`,
        ),
        ...options.assertions,
      ]

      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("retirement plan append failed")
      }

      return "written"
    } catch (cause) {
      if (cause instanceof Error && cause.message.includes("record_retirement_plan_conflict")) {
        return "conflict"
      }

      return new Error("retirement plan append failed", { cause })
    }
  }

  async find(
    options: OperationOptions,
    id: string,
  ): Promise<RecordRetirementVerificationPlanEntity | null | Error> {
    if (options.assertions.length === 0) {
      return new Error("retirement plan authorization required")
    }

    try {
      const statements = [
        ...options.assertions,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json,digest FROM system_record_retirement_plans WHERE id=${id}`,
        ),
        ...options.assertions,
      ]

      const results = await this.c.env.DB.batch<{ snapshot_json: string; digest: string }>(
        statements,
      )

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("retirement plan read failed")
      }

      const row = results[options.assertions.length]?.results[0]

      if (row === undefined) {
        return null
      }

      return RecordRetirementVerificationPlanEntity.restore(
        JSON.parse(row.snapshot_json),
        row.digest,
      )
    } catch (cause) {
      return new Error("retirement plan read failed", { cause })
    }
  }
}
