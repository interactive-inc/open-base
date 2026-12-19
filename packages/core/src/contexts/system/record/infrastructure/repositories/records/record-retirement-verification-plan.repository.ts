import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import { RecordRetirementVerificationPlanEntity } from "@open-base/core/system/record/domain/entities/record-retirement-verification-plan.entity"

type Context = SystemD1Context & Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>

/** 検査対象を監査と同時に固定し、再開時に保存した計画のdigestを検査する。 */
export class RecordRetirementVerificationPlanRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async append(
    plan: RecordRetirementVerificationPlanEntity,
  ): Promise<"written" | "conflict" | Error> {
    if (this.c.assertions.length === 0) return new Error("retirement plan authorization required")
    const audit = plan.audit()
    if (audit instanceof Error) return audit
    try {
      const statements = [
        ...this.c.assertions,
        ...openAuditWriter(this.c).prepareAppend(audit),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_record_retirement_plans
          (id,freeze_id,digest,audit_event_id,snapshot_json) VALUES (${plan.snapshot.id},${plan.snapshot.freezeId},${plan.digest},${plan.snapshot.auditEventId},${JSON.stringify(plan.snapshot)})`,
        ),
        ...this.c.assertions,
      ]
      const results = await this.c.env.DB.batch(statements)
      if (results.length !== statements.length || results.some((result) => !result.success))
        return new Error("retirement plan append failed")
      return "written"
    } catch (cause) {
      if (cause instanceof Error && cause.message.includes("record_retirement_plan_conflict"))
        return "conflict"
      return new Error("retirement plan append failed", { cause })
    }
  }

  async find(id: string): Promise<RecordRetirementVerificationPlanEntity | null | Error> {
    if (this.c.assertions.length === 0) return new Error("retirement plan authorization required")
    try {
      const statements = [
        ...this.c.assertions,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json,digest FROM system_record_retirement_plans WHERE id=${id}`,
        ),
        ...this.c.assertions,
      ]
      const results = await this.c.env.DB.batch<{ snapshot_json: string; digest: string }>(
        statements,
      )
      if (results.length !== statements.length || results.some((result) => !result.success))
        return new Error("retirement plan read failed")
      const row = results[this.c.assertions.length]?.results[0]
      if (row === undefined) return null
      return RecordRetirementVerificationPlanEntity.restore(
        JSON.parse(row.snapshot_json),
        row.digest,
      )
    } catch (cause) {
      return new Error("retirement plan read failed", { cause })
    }
  }
}
