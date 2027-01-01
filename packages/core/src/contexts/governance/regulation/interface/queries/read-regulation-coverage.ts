import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  regulationEvents as events,
  regulationAcknowledgments as acknowledgments,
} from "@open-base/core/database/schema/governance/regulation"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"

type Props = Readonly<{ regulationId: string; revision: number }>

/** 同じ版に対する有効な周知の対象者を一度ずつ数え、確認のない人を返す。 */
export class ReadRegulationCoverage {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const withdrawn = alias(events, "withdrawn")

    const rows = await this.c.env.DB.batch<{ employee_id: string; acknowledged_at: string | null }>(
      [
        toD1Statement(
          this.c.env.DB,
          sql`
        SELECT DISTINCT target.value AS employee_id, ${acknowledgments.acknowledgedAt} AS acknowledged_at
        FROM ${events}
        JOIN json_each(${events.targetEmployeeIdsJson}) AS target
        LEFT JOIN ${acknowledgments} ON ${acknowledgments.regulationId} = ${events.regulationId}
          AND ${acknowledgments.revision} = ${events.revision}
          AND ${acknowledgments.employeeId} = target.value
        WHERE ${events.regulationId} = ${props.regulationId}
          AND ${events.revision} = ${props.revision}
          AND ${events.kind} = 'notified'
          AND NOT EXISTS (
            SELECT 1 FROM ${events} AS withdrawn WHERE ${withdrawn.retractsId} = ${events.id}
          )
        ORDER BY target.value`,
        ),
        ...this.c.var.revisions.access.guards,
      ],
    )

    const result = rows[0]

    if (!result) {
      throw new Error("regulation_acknowledgments_unavailable")
    }

    const pending = result.results.filter((row) => row.acknowledged_at === null)

    return {
      revision: props.revision,
      target_count: result.results.length,
      acknowledged_count: result.results.length - pending.length,
      pending_employee_ids: pending.map((row) => row.employee_id),
    }
  }
}
