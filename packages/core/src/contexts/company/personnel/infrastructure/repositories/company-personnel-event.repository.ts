import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { CompanyPersonnelEventEntity } from "@open-base/core/company/personnel/domain/entities/company-personnel-event.entity"
import { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"

type Row = Readonly<{
  sequence: number
  id: string
  employee_id: string
  kind: string
  event_on: string
  recorded_at: number
  payload_fingerprint: string
  corrects_action_id: string | null
  corrected_by_action_id: string | null
  summary_json: string
}>

const selectEvent = sql`SELECT action.rowid AS sequence, action.id, action.employee_id, action.kind,
 action.event_on, action.recorded_at, action.payload_fingerprint, action.corrects_action_id, action.summary_json,
 (SELECT correction.id FROM company_personnel_actions correction WHERE correction.corrects_action_id = action.id) AS corrected_by_action_id
 FROM company_personnel_actions action`

/** 追記済みの人事発令を、記録した順に読む。 */
export class CompanyPersonnelEventRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async list(
    input: Readonly<{ after: number; limit: number; recordedSince: number }>,
  ): Promise<ReadonlyArray<CompanyPersonnelEventEntity> | Error> {
    if (
      !Number.isSafeInteger(input.after) ||
      input.after < 0 ||
      !Number.isSafeInteger(input.limit) ||
      input.limit < 1 ||
      input.limit > 100 ||
      !Number.isSafeInteger(input.recordedSince) ||
      input.recordedSince < 0
    ) {
      return this.unavailable()
    }

    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`${selectEvent} WHERE action.rowid > ${input.after} AND action.recorded_at >= ${input.recordedSince} ORDER BY action.rowid LIMIT ${input.limit}`,
      ).all<Row>()

      if (!rows.success) {
        return this.unavailable()
      }

      const events: CompanyPersonnelEventEntity[] = []

      for (const row of rows.results) {
        const event = this.restore(row)

        if (event instanceof Error) {
          return event
        }

        events.push(event)
      }

      return events
    } catch (cause) {
      return this.unavailable(cause)
    }
  }

  private restore(row: Row): CompanyPersonnelEventEntity | Error {
    try {
      return CompanyPersonnelEventEntity.create({
        sequence: row.sequence,
        id: row.id,
        employeeId: row.employee_id,
        kind: row.kind,
        eventOn: row.event_on,
        recordedAt: row.recorded_at,
        fingerprint: row.payload_fingerprint,
        correctsActionId: row.corrects_action_id,
        correctedByActionId: row.corrected_by_action_id,
        summary: JSON.parse(row.summary_json),
      })
    } catch (cause) {
      return this.unavailable(cause)
    }
  }

  private unavailable(cause?: unknown): CompanyUnavailableError {
    return new CompanyUnavailableError(
      "人事発令の配送元を確認できません",
      "company_personnel_event_unavailable",
      { cause },
    )
  }
}
