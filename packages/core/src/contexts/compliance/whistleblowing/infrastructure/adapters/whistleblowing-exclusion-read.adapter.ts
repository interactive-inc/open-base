import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { whistleblowingExclusionRevisions as exclusions } from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 担当者の文脈を作る前に、要求した担当者がその通報から外されているかを読む。読み書きと同じバッチで、外されて
 * いないことを確かめる文も作る。
 */
export class WhistleblowingExclusionReadAdapter {
  constructor(private readonly c: Context) {}

  /**
   * 従業員を外したまま取り消していない通報の識別子を選ぶ問い合わせ。担当者の一覧、中身の読み取り、監査、集計、
   * 新しい受付の知らせのどれもが、この問い合わせで外された通報を除く。
   */
  static excludedReportIds(employeeId: string): SQL {
    return sql`SELECT json_extract(excluded.snapshot_json, '$.report_id') FROM ${exclusions} excluded
      WHERE excluded.revision = 1
        AND json_extract(excluded.snapshot_json, '$.employee_id') = ${employeeId}
        AND NOT EXISTS (SELECT 1 FROM ${exclusions} lifted
          WHERE lifted.record_id = excluded.record_id AND lifted.revision = 2)`
  }

  /** 従業員がその通報から外されているか。 */
  async isExcluded(reportId: string, employeeId: string) {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT 1 AS excluded WHERE ${reportId} IN (${WhistleblowingExclusionReadAdapter.excludedReportIds(employeeId)})`,
    ).first<{ excluded: number }>()

    return row !== null
  }

  /** 読み書きの時にも、従業員がその通報から外されていないことを確かめる文。外されていればバッチを取り消す。 */
  requireNotExcluded(reportId: string, employeeId: string) {
    return batchGuard(
      this.c.env.DB,
      sql`${reportId} NOT IN (${WhistleblowingExclusionReadAdapter.excludedReportIds(employeeId)})`,
    )
  }
}
