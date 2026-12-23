import { coveragePageFields } from "@open-base/core/system/record/lib/preservation/record-coverage-page-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { RecordCoveragePageEntity } from "@open-base/core/system/record/domain/entities/record-coverage-page.entity"

type OperationOptions = Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>

/** 照合ページを監査・明細と同じtransactionへ追加し、末尾から分割処理を再開する。 */
export class RecordCoveragePageRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  withAuthorization(options: OperationOptions) {
    return Object.freeze({
      findLatest: this.findLatest.bind(this, options),
      find: this.find.bind(this, options),
      append: this.append.bind(this, options),
    })
  }

  findLatest(options: OperationOptions, input: Readonly<{ freezeId: string; recordKind: string }>) {
    return this.read(
      options,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json,digest FROM system_record_coverage_pages
      WHERE freeze_id=${input.freezeId} AND record_kind=${input.recordKind} ORDER BY sequence DESC LIMIT 1`,
      ),
    )
  }

  find(
    options: OperationOptions,
    id: string | Readonly<{ freezeId: string; recordKind: string; sequence: number }>,
  ) {
    if (typeof id !== "string") {
      return this.read(
        options,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json,digest FROM system_record_coverage_pages
          WHERE freeze_id=${id.freezeId} AND record_kind=${id.recordKind} AND sequence=${id.sequence}`,
        ),
      )
    }

    return this.read(
      options,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json,digest FROM system_record_coverage_pages WHERE id=${id}`,
      ),
    )
  }

  async append(
    options: OperationOptions,
    page: RecordCoveragePageEntity,
    audit: SystemAuditEventProps,
  ): Promise<"written" | "conflict" | Error> {
    if (options.assertions.length === 0) {
      return new Error("coverage authorization required")
    }

    const value = coveragePageFields(page)

    try {
      const statements = [
        ...options.assertions,
        ...new SystemAuditWriter(this.c).prepareAppend(audit),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_record_coverage_pages
          (id,freeze_id,record_kind,sequence,digest,previous_digest,after_cursor,next_cursor,audit_event_id,snapshot_json)
          VALUES (${value.id},${value.freezeId},${value.recordKind},${value.sequence},${page.digest},${value.previousDigest},${value.afterCursor},${value.nextCursor},${audit.eventId},${JSON.stringify(value)})`,
        ),
        ...options.assertions,
      ]

      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("coverage page append failed")
      }

      return "written"
    } catch (cause) {
      if (
        cause instanceof Error &&
        /record_coverage_(page_conflict|page_gap|entry_duplicate)/.test(cause.message)
      ) {
        return "conflict"
      }

      return new Error("coverage page append failed", { cause })
    }
  }

  private async read(
    options: OperationOptions,
    query: D1PreparedStatement,
  ): Promise<RecordCoveragePageEntity | null | Error> {
    if (options.assertions.length === 0) {
      return new Error("coverage authorization required")
    }

    try {
      const statements = [...options.assertions, query, ...options.assertions]

      const results = await this.c.env.DB.batch<{ snapshot_json: string; digest: string }>(
        statements,
      )

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("coverage page read failed")
      }

      const row = results[options.assertions.length]?.results[0]

      if (row === undefined) {
        return null
      }

      return RecordCoveragePageEntity.restore(JSON.parse(row.snapshot_json), row.digest)
    } catch (cause) {
      return new Error("coverage page read failed", { cause })
    }
  }
}
