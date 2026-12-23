import { verificationReceiptFields } from "@open-base/core/system/record/lib/preservation/record-retirement-verification-receipt-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { RecordRetirementVerificationReceiptEntity } from "@open-base/core/system/record/domain/entities/record-retirement-verification-receipt.entity"

type OperationOptions = Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>

/** ページ検査を監査と同時に保存し、計画内の連続した末尾から再開する。 */
export class RecordRetirementVerificationReceiptRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  withAuthorization(options: OperationOptions) {
    return Object.freeze({
      append: this.append.bind(this, options),
      find: this.find.bind(this, options),
      findLatest: this.findLatest.bind(this, options),
    })
  }

  async append(
    options: OperationOptions,
    receipt: RecordRetirementVerificationReceiptEntity,
  ): Promise<"written" | "conflict" | Error> {
    if (options.assertions.length === 0) {
      return new Error("retirement receipt authorization required")
    }

    const audit = receipt.audit()

    if (audit instanceof Error) {
      return audit
    }

    try {
      const statements = [
        ...options.assertions,
        ...new SystemAuditWriter(this.c).prepareAppend(audit),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_record_retirement_receipts
          (id,plan_id,ordinal,digest,coverage_page_id,audit_event_id,snapshot_json) VALUES (${receipt.id},${receipt.planId},${receipt.ordinal},${receipt.digest},${receipt.coveragePageId},${receipt.auditEventId},${JSON.stringify(verificationReceiptFields(receipt))})`,
        ),
        ...options.assertions,
      ]

      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("retirement receipt append failed")
      }

      return "written"
    } catch (cause) {
      if (cause instanceof Error && cause.message.includes("record_retirement_receipt_conflict")) {
        return "conflict"
      }

      return new Error("retirement receipt append failed", { cause })
    }
  }

  find(options: OperationOptions, id: string) {
    return this.read(
      options,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json,digest FROM system_record_retirement_receipts WHERE id=${id}`,
      ),
    )
  }

  findLatest(options: OperationOptions, planId: string) {
    return this.read(
      options,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json,digest FROM system_record_retirement_receipts WHERE plan_id=${planId} ORDER BY ordinal DESC LIMIT 1`,
      ),
    )
  }

  private async read(
    options: OperationOptions,
    query: D1PreparedStatement,
  ): Promise<RecordRetirementVerificationReceiptEntity | null | Error> {
    if (options.assertions.length === 0) {
      return new Error("retirement receipt authorization required")
    }

    try {
      const statements = [...options.assertions, query, ...options.assertions]

      const results = await this.c.env.DB.batch<{ snapshot_json: string; digest: string }>(
        statements,
      )

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("retirement receipt read failed")
      }

      const row = results[options.assertions.length]?.results[0]

      if (row === undefined) {
        return null
      }

      return RecordRetirementVerificationReceiptEntity.restore(
        JSON.parse(row.snapshot_json),
        row.digest,
      )
    } catch (cause) {
      return new Error("retirement receipt read failed", { cause })
    }
  }
}
