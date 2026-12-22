import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  whistleblowingAccessEvents as events,
  whistleblowingReports as reports,
} from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import { WhistleblowingExclusionReadAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-exclusion-read.adapter"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 新しい受付の知らせのために、通報者が受け付けを済ませたか情報を足した日を読む。通報者の監査の行は日だけを持つので、
 * 時刻は読めない。担当者が受け持つ種類の通報のうち、担当者が外されていない通報の日だけを返し、通報の識別子は
 * 返さない。
 */
export class WhistleblowingIntakeNoticeAdapter {
  constructor(private readonly c: Context) {}

  /** `from` から `before` の前日までで、知らせる日。 */
  async datesFor(
    input: Readonly<{
      employeeId: string
      kinds: ReadonlyArray<string>
      from: string
      before: string
    }>,
  ): Promise<string[]> {
    const results = (
      await toD1Statement(
        this.c.env.DB,
        sql`SELECT DISTINCT event.occurred_on AS occurred_on FROM ${events} event
        JOIN ${reports} report ON report.id = event.report_id
        WHERE event.actor = 'reporter' AND event.action IN ('submitted', 'message_added')
          AND event.occurred_on >= ${input.from} AND event.occurred_on < ${input.before}
          AND json_extract(report.content_json, '$.kind') IN (SELECT value FROM json_each(${JSON.stringify(input.kinds)}))
          AND report.id NOT IN (${WhistleblowingExclusionReadAdapter.excludedReportIds(input.employeeId)})
        ORDER BY event.occurred_on`,
      ).all<{ occurred_on: string }>()
    ).results

    return results.map((row) => row.occurred_on)
  }
}
