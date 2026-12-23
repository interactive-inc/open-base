import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  whistleblowingEntries as entries,
  whistleblowingReportRevisions as revisions,
  whistleblowingReports as reports,
} from "@open-base/core/database/schema/compliance/whistleblowing"
import type { SuppressWhistleblowingSummaryService } from "@open-base/core/compliance/whistleblowing/domain/services/suppress-whistleblowing-summary.service"
import type { WhistleblowingHandler } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-handler.value"
import { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { WhistleblowingExclusionReadAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-exclusion-read.adapter"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 件数を伏せる判断に渡す、年度ごとの件数。 */
type WhistleblowingSummaryCounts = Parameters<
  SuppressWhistleblowingSummaryService["suppressWhistleblowingSummary"]
>[0]

type WhistleblowingSummaryQuery = Readonly<{
  fromYear: number
  toYear: number
  /** 会社の年度の始まりの月。 */
  startMonth: number
}>

/**
 * 運用の実績の概要のための件数。受け持つ種類の通報のうち担当者が外されていない通報を、受け付けた年度ごとに、今の状態で
 * 数える。中身、日、識別子は返さない。数えたことは通報の監査に、通報を指さない行として残す。
 */
export class WhistleblowingSummaryAdapter {
  constructor(private readonly c: Context) {}

  async count(
    query: WhistleblowingSummaryQuery,
    handler: WhistleblowingHandler,
  ): Promise<Map<number, WhistleblowingSummaryCounts>> {
    const kinds = JSON.stringify(handler.kinds)

    const yearOf = sql`(CAST(strftime('%Y', report.received_on) AS INTEGER)
      - (CAST(strftime('%m', report.received_on) AS INTEGER) < ${query.startMonth}))`

    const result = (
      await this.c.env.DB.batch<{
        year: number
        received: number
        in_progress: number
        closed: number
        corrected: number
      }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT year, count(*) AS received,
            sum(status != 'closed') AS in_progress, sum(status = 'closed') AS closed,
            sum(corrected) AS corrected
          FROM (
            SELECT ${yearOf} AS year,
              coalesce((SELECT json_extract(latest.snapshot_json, '$.status') FROM ${revisions} latest
                WHERE latest.record_id = report.id ORDER BY latest.revision DESC LIMIT 1), 'received') AS status,
              (EXISTS (SELECT 1 FROM ${entries} entry
                  WHERE json_extract(entry.snapshot_json, '$.report_id') = report.id
                    AND json_extract(entry.snapshot_json, '$.kind') = 'corrective_measure')
                OR coalesce((SELECT json_extract(latest.snapshot_json, '$.outcome') FROM ${revisions} latest
                  WHERE latest.record_id = report.id ORDER BY latest.revision DESC LIMIT 1), '') = 'corrected')
                AS corrected
            FROM ${reports} report
            WHERE json_extract(report.content_json, '$.kind') IN (SELECT value FROM json_each(${kinds}))
              AND report.id NOT IN (${WhistleblowingExclusionReadAdapter.excludedReportIds(handler.employeeId)})
          )
          WHERE year BETWEEN ${query.fromYear} AND ${query.toYear}
          GROUP BY year`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const counts = new Map<number, WhistleblowingSummaryCounts>()

    for (const row of result?.results ?? []) {
      counts.set(row.year, {
        received: row.received,
        inProgress: row.in_progress,
        closed: row.closed,
        corrected: row.corrected,
      })
    }

    await this.c.env.DB.batch([
      ...this.c.var.revisions.access.guards,
      new WhistleblowingAccessEventRepository(this.c).prepareAccess({
        action: "summary_read",
        occurredOn: handler.today,
        reportId: null,
        records: [],
      }),
    ])

    return counts
  }
}
